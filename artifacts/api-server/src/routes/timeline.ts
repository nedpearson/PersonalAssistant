import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  buildTimeline,
  findConflicts,
  findNext,
  TIMELINE_KINDS,
  type TimelineKind,
} from "../services/timeline/lifeTimelineService";

const router: IRouter = Router();

const kindSchema = z.enum(TIMELINE_KINDS);

const windowSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  kinds: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v): TimelineKind[] | undefined => {
      if (v === undefined) return undefined;
      const list = Array.isArray(v) ? v : v.split(",");
      const out: TimelineKind[] = [];
      for (const k of list) {
        const r = kindSchema.safeParse(k.trim());
        if (r.success) out.push(r.data);
      }
      return out.length > 0 ? out : undefined;
    }),
});

function resolveWindow(parsed: z.infer<typeof windowSchema>) {
  const now = new Date();
  const from = parsed.from ?? now;
  const to = parsed.to ?? new Date(now.getTime() + 24 * 3600_000);
  if (to.getTime() < from.getTime()) {
    throw new Error("`to` must be after `from`");
  }
  // Cap horizon to 14 days to bound cost.
  const maxTo = new Date(from.getTime() + 14 * 24 * 3600_000);
  return { from, to: to > maxTo ? maxTo : to, kinds: parsed.kinds };
}

router.get("/timeline", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = windowSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "InvalidQuery", message: parsed.error.message });
    return;
  }
  try {
    const opts = resolveWindow(parsed.data);
    const timeline = await buildTimeline(userId, opts);
    res.json(timeline);
  } catch (err) {
    res
      .status(422)
      .json({ error: "InvalidQuery", message: err instanceof Error ? err.message : "bad request" });
  }
});

router.get("/timeline/conflicts", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = windowSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "InvalidQuery", message: parsed.error.message });
    return;
  }
  try {
    const opts = resolveWindow(parsed.data);
    const timeline = await buildTimeline(userId, { ...opts, kinds: ["event"] });
    const conflicts = findConflicts(timeline.items);
    res.json({
      from: timeline.from,
      to: timeline.to,
      conflicts: conflicts.map((c) => ({
        a: { id: c.a.id, objectId: c.a.objectId, title: c.a.title, at: c.a.at },
        b: { id: c.b.id, objectId: c.b.objectId, title: c.b.title, at: c.b.at },
        overlapMin: c.overlapMin,
      })),
    });
  } catch (err) {
    res
      .status(422)
      .json({ error: "InvalidQuery", message: err instanceof Error ? err.message : "bad request" });
  }
});

router.get("/timeline/next", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = windowSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "InvalidQuery", message: parsed.error.message });
    return;
  }
  try {
    const opts = resolveWindow(parsed.data);
    const timeline = await buildTimeline(userId, opts);
    const next = findNext(timeline.items, { after: new Date(), kinds: opts.kinds });
    res.json({ next });
  } catch (err) {
    res
      .status(422)
      .json({ error: "InvalidQuery", message: err instanceof Error ? err.message : "bad request" });
  }
});

export default router;
