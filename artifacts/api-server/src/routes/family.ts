import { Router, type IRouter, type Response } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listFamilyMembers,
  getFamilyMember,
  createFamilyMember,
  updateFamilyMember,
  deleteFamilyMember,
  listKidProfiles,
  createKidProfile,
  updateKidProfile,
  deleteKidProfile,
} from "../services/family/familyService";

const router: IRouter = Router();

const uuidParam = z.object({ id: z.string().uuid() });
function parseId(req: { params: { id?: string } }, res: Response): string | null {
  const p = uuidParam.safeParse({ id: req.params.id });
  if (!p.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id (must be UUID)." });
    return null;
  }
  return p.data.id;
}

const createMemberBody = z.object({
  name: z.string().min(1),
  relationship: z.string().max(32).nullable().optional(),
  email: z.string().max(320).nullable().optional(),
  phone: z.string().max(32).nullable().optional(),
  linkedUserId: z.string().uuid().nullable().optional(),
});

const updateMemberBody = z.object({
  name: z.string().min(1).optional(),
  relationship: z.string().max(32).nullable().optional(),
  email: z.string().max(320).nullable().optional(),
  phone: z.string().max(32).nullable().optional(),
  linkedUserId: z.string().uuid().nullable().optional(),
});

router.get("/family/members", requireAuth, async (req: AuthRequest, res) => {
  const members = await listFamilyMembers(req.userId);
  res.json({ members });
});

router.get("/family/members/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const member = await getFamilyMember(req.userId, id);
  if (!member) {
    res.status(404).json({ error: "NotFound", message: "Family member not found." });
    return;
  }
  res.json({ member });
});

router.post("/family/members", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createMemberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const member = await createFamilyMember(req.userId, parsed.data, "web");
  res.status(201).json({ member });
});

router.patch("/family/members/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const parsed = updateMemberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const member = await updateFamilyMember(req.userId, id, parsed.data, "web");
  if (!member) {
    res.status(404).json({ error: "NotFound", message: "Family member not found." });
    return;
  }
  res.json({ member });
});

router.delete("/family/members/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const ok = await deleteFamilyMember(req.userId, id, "web");
  if (!ok) {
    res.status(404).json({ error: "NotFound", message: "Family member not found." });
    return;
  }
  res.json({ ok: true });
});

const createKidBody = z.object({
  name: z.string().min(1),
  familyMemberId: z.string().uuid().nullable().optional(),
  birthdate: z.string().nullable().optional(),
  school: z.string().nullable().optional(),
  grade: z.string().max(16).nullable().optional(),
  notes: z.string().nullable().optional(),
});

const updateKidBody = z.object({
  name: z.string().min(1).optional(),
  familyMemberId: z.string().uuid().nullable().optional(),
  birthdate: z.string().nullable().optional(),
  school: z.string().nullable().optional(),
  grade: z.string().max(16).nullable().optional(),
  notes: z.string().nullable().optional(),
});

router.get("/family/kids", requireAuth, async (req: AuthRequest, res) => {
  const kids = await listKidProfiles(req.userId);
  res.json({ kids });
});

router.post("/family/kids", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createKidBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const kid = await createKidProfile(req.userId, parsed.data, "web");
  res.status(201).json({ kid });
});

router.patch("/family/kids/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const parsed = updateKidBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const kid = await updateKidProfile(req.userId, id, parsed.data, "web");
  if (!kid) {
    res.status(404).json({ error: "NotFound", message: "Kid profile not found." });
    return;
  }
  res.json({ kid });
});

router.delete("/family/kids/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const ok = await deleteKidProfile(req.userId, id, "web");
  if (!ok) {
    res.status(404).json({ error: "NotFound", message: "Kid profile not found." });
    return;
  }
  res.json({ ok: true });
});

export default router;
