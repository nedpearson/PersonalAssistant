import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import { requireConnectorOwner } from "../middleware/requireConnectorOwner";
import { syncEmails, getThreadsForUser, getMessagesForThread, markThreadRead } from "../services/emailSync";
import { sendMessage, trashMessage, modifyLabels } from "../services/gmail";
import { db, emailThreadsTable, emailMessagesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router: IRouter = Router();

// POST /email/sync
const syncSchema = z.object({
  maxThreads: z.number().int().min(1).max(200).optional(),
  query: z.string().optional(),
});

router.post("/email/sync", requireAuth, requireConnectorOwner, async (req, res) => {
  const parsed = syncSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const result = await syncEmails((req as AuthRequest).userId, parsed.data);
    res.json({ ok: true, ...result });
  } catch (err) {
    req.log.error({ err }, "email sync failed");
    const e = err as Error;
    res.status(502).json({ error: "SyncError", message: e.message });
  }
});

// GET /email/threads
const threadsQuerySchema = z.object({
  category: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

router.get("/email/threads", requireAuth, async (req, res) => {
  const parsed = threadsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const threads = await getThreadsForUser((req as AuthRequest).userId, parsed.data);
    res.json({ threads });
  } catch (err) {
    req.log.error({ err }, "list threads failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list threads" });
  }
});

// GET /email/threads/:id/messages
router.get("/email/threads/:id/messages", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const threadId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

  const [thread] = await db
    .select()
    .from(emailThreadsTable)
    .where(and(eq(emailThreadsTable.id, threadId), eq(emailThreadsTable.userId, userId)));

  if (!thread) {
    res.status(404).json({ error: "NotFound", message: "Thread not found" });
    return;
  }

  try {
    const messages = await getMessagesForThread(userId, threadId);
    res.json({ thread, messages });
  } catch (err) {
    req.log.error({ err }, "get thread messages failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get messages" });
  }
});

// POST /email/threads/:id/read — mark thread as read
router.post("/email/threads/:id/read", requireAuth, requireConnectorOwner, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const threadId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

  try {
    await markThreadRead(userId, threadId);

    // Also mark read in Gmail for each message in thread
    const messages = await db
      .select({ providerMessageId: emailMessagesTable.providerMessageId, isRead: emailMessagesTable.isRead })
      .from(emailMessagesTable)
      .where(and(eq(emailMessagesTable.threadId, threadId), eq(emailMessagesTable.userId, userId)));

    for (const msg of messages) {
      if (!msg.isRead && msg.providerMessageId) {
        try {
          await modifyLabels(userId, msg.providerMessageId, [], ["UNREAD"]);
        } catch {
          // best-effort
        }
      }
    }

    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "mark read failed");
    res.status(500).json({ error: "InternalError", message: "Failed to mark as read" });
  }
});

// POST /email/send
const sendSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
  replyToMessageId: z.string().optional(),
  threadId: z.string().optional(),
});

router.post("/email/send", requireAuth, requireConnectorOwner, async (req, res) => {
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const sent = await sendMessage((req as AuthRequest).userId, parsed.data);
    res.status(201).json({ messageId: sent.id, threadId: sent.threadId });
  } catch (err) {
    req.log.error({ err }, "send email failed");
    const e = err as Error;
    res.status(502).json({ error: "SendError", message: e.message });
  }
});

// DELETE /email/messages/:id — trash a message
router.delete("/email/messages/:id", requireAuth, requireConnectorOwner, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const msgId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

  const [msg] = await db
    .select()
    .from(emailMessagesTable)
    .where(and(eq(emailMessagesTable.id, msgId), eq(emailMessagesTable.userId, userId)));

  if (!msg) {
    res.status(404).json({ error: "NotFound", message: "Message not found" });
    return;
  }

  try {
    if (msg.providerMessageId) {
      await trashMessage(userId, msg.providerMessageId);
    }
    await db
      .update(emailMessagesTable)
      .set({ status: "trashed", updatedAt: new Date() })
      .where(eq(emailMessagesTable.id, msg.id));
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "trash message failed");
    const e = err as Error;
    res.status(502).json({ error: "TrashError", message: e.message });
  }
});

export default router;
