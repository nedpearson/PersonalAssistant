import { Router, type IRouter } from "express";
import { eq, asc, and } from "drizzle-orm";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../../middleware/requireAuth";
import { db, conversations, messages } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";
import { buildUserContext } from "../../services/aiContext";

const router: IRouter = Router();

// GET /openai/conversations — list conversations belonging to the authenticated user
router.get("/openai/conversations", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const all = await db
    .select()
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(asc(conversations.createdAt));
  res.json(all);
});

// POST /openai/conversations — create a new conversation for the authenticated user
const createSchema = z.object({ title: z.string().min(1) });

router.post("/openai/conversations", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: z.prettifyError(parsed.error) });
    return;
  }
  const [conv] = await db
    .insert(conversations)
    .values({ ...parsed.data, userId })
    .returning();
  res.status(201).json(conv);
});

// GET /openai/conversations/:id — get conversation with messages (owner only)
router.get("/openai/conversations/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const idParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
  if (!conv) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));
  res.json({ ...conv, messages: msgs });
});

// DELETE /openai/conversations/:id (owner only)
router.delete("/openai/conversations/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const idParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
  if (!conv) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await db.delete(conversations).where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
  res.status(204).send();
});

// GET /openai/conversations/:id/messages (owner only)
router.get("/openai/conversations/:id/messages", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const idParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
  if (!conv) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));
  res.json(msgs);
});

// POST /openai/conversations/:id/messages — SSE streaming chat (owner only)
const sendSchema = z.object({ content: z.string().min(1) });

router.post("/openai/conversations/:id/messages", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const idParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: z.prettifyError(parsed.error) });
    return;
  }

  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
  if (!conv) { res.status(404).json({ error: "Not found" }); return; }

  // Save user message
  await db.insert(messages).values({ conversationId: id, role: "user", content: parsed.data.content });

  // Load history
  const history = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));

  // Build context from user's calendar and email
  let userContext = "";
  try {
    userContext = await buildUserContext(userId);
  } catch {
    // non-fatal — AI still works without context
  }

  const systemPrompt = [
    "You are LifeFlow AI, a personal life-flow assistant. You help the user manage their schedule, emails, tasks, and daily life.",
    "You are concise, warm, and helpful. Format responses with markdown when useful.",
    userContext ? `\n\nHere is the user's current context:\n${userContext}` : "",
  ].join("");

  const chatMessages = [
    { role: "system" as const, content: systemPrompt },
    ...history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
  ];

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  let fullResponse = "";
  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.4",
      max_completion_tokens: 4096,
      messages: chatMessages,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        fullResponse += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }
  } catch (err) {
    req.log.error({ err }, "openai stream error");
    res.write(`data: ${JSON.stringify({ error: "AI error" })}\n\n`);
  }

  // Save assistant message
  if (fullResponse) {
    await db.insert(messages).values({ conversationId: id, role: "assistant", content: fullResponse });
  }

  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

export default router;
