import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listFamilyMembers,
  createFamilyMember,
  updateFamilyMember,
  deleteFamilyMember,
} from "../services/familyService";

const router: IRouter = Router();

const idSchema = z.object({ id: z.string().uuid() });

const createSchema = z.object({
  name: z.string().min(1).max(120),
  relationship: z.string().max(32).nullable().optional(),
  email: z.string().email().max(320).nullable().optional(),
  phone: z.string().max(32).nullable().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  relationship: z.string().max(32).nullable().optional(),
  email: z.string().email().max(320).nullable().optional(),
  phone: z.string().max(32).nullable().optional(),
});

function serialize(m: Awaited<ReturnType<typeof listFamilyMembers>>[number]) {
  return {
    id: m.id,
    name: m.name,
    relationship: m.relationship,
    email: m.email,
    phone: m.phone,
    linkedUserId: m.linkedUserId,
    source: m.source,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

router.get("/family/members", requireAuth, async (req, res) => {
  try {
    const rows = await listFamilyMembers((req as AuthRequest).userId);
    res.json({ members: rows.map(serialize) });
  } catch (err) {
    req.log.error({ err }, "list family members failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list family members" });
  }
});

router.post("/family/members", requireAuth, async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const row = await createFamilyMember((req as AuthRequest).userId, parsed.data);
    res.status(201).json({ member: serialize(row) });
  } catch (err) {
    req.log.error({ err }, "create family member failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create family member" });
  }
});

router.patch("/family/members/:id", requireAuth, async (req, res) => {
  const ip = idSchema.safeParse({ id: req.params.id });
  if (!ip.success) {
    res.status(422).json({ error: "InvalidParam", message: "id must be a UUID" });
    return;
  }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const row = await updateFamilyMember((req as AuthRequest).userId, ip.data.id, parsed.data);
    if (!row) {
      res.status(404).json({ error: "NotFound", message: "Family member not found" });
      return;
    }
    res.json({ member: serialize(row) });
  } catch (err) {
    req.log.error({ err }, "update family member failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update family member" });
  }
});

router.delete("/family/members/:id", requireAuth, async (req, res) => {
  const ip = idSchema.safeParse({ id: req.params.id });
  if (!ip.success) {
    res.status(422).json({ error: "InvalidParam", message: "id must be a UUID" });
    return;
  }
  try {
    const ok = await deleteFamilyMember((req as AuthRequest).userId, ip.data.id);
    if (!ok) {
      res.status(404).json({ error: "NotFound", message: "Family member not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "delete family member failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete family member" });
  }
});

export default router;
