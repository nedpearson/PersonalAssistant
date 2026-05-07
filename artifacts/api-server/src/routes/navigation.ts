import { Router, type IRouter, type Response } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import * as savedLocations from "../services/navigation/savedLocationService";
import * as aliases from "../services/navigation/locationAliasService";
import {
  getPreference,
  upsertPreference,
  navigate,
  listHistory,
  type NavProvider,
} from "../services/navigation/navigationService";

const router: IRouter = Router();

const uuidParamSchema = z.object({ id: z.string().uuid() });
function parseIdParam(req: { params: { id?: string } }, res: Response): string | null {
  const parsed = uuidParamSchema.safeParse({ id: req.params.id });
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id (must be UUID)." });
    return null;
  }
  return parsed.data.id;
}

const PROVIDERS = ["waze", "google_maps", "apple_maps"] as const;
const TRAVEL_MODES = ["driving", "walking", "bicycling", "transit"] as const;

// ─── Saved locations ────────────────────────────────────────────────────────

const savedLocationInputSchema = z.object({
  label: z.string().min(1).max(128),
  address: z.string().min(1).max(2000),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  category: z.string().max(32).nullable().optional(),
  isFavorite: z.boolean().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

router.get("/navigation/saved-locations", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const rows = await savedLocations.listSavedLocations(userId);
  res.json({ locations: rows });
});

router.post("/navigation/saved-locations", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = savedLocationInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const row = await savedLocations.createSavedLocation(userId, parsed.data);
  res.status(201).json({ location: row });
});

router.put("/navigation/saved-locations/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const parsed = savedLocationInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const row = await savedLocations.updateSavedLocation(userId, id, parsed.data);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Saved location not found." });
    return;
  }
  res.json({ location: row });
});

router.delete("/navigation/saved-locations/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const row = await savedLocations.deleteSavedLocation(userId, id);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Saved location not found." });
    return;
  }
  res.json({ ok: true });
});

// ─── Location aliases ───────────────────────────────────────────────────────

const aliasInputSchema = z.object({
  alias: z.string().min(1).max(128),
  savedLocationId: z.string().uuid().nullable().optional(),
  address: z.string().max(2000).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});

router.get("/navigation/aliases", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const rows = await aliases.listAliases(userId);
  res.json({ aliases: rows });
});

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const direct = (err as { code?: unknown }).code;
  if (direct === "23505") return true;
  const cause = (err as { cause?: unknown }).cause;
  if (cause && typeof cause === "object" && (cause as { code?: unknown }).code === "23505") {
    return true;
  }
  return false;
}

router.post("/navigation/aliases", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = aliasInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const row = await aliases.createAlias(userId, parsed.data);
    res.status(201).json({ alias: row });
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({ error: "AliasConflict", message: "Alias already exists for this user." });
      return;
    }
    req.log.error({ err }, "create alias failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create alias." });
  }
});

router.put("/navigation/aliases/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const parsed = aliasInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const row = await aliases.updateAlias(userId, id, parsed.data);
    if (!row) {
      res.status(404).json({ error: "NotFound", message: "Alias not found." });
      return;
    }
    res.json({ alias: row });
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({ error: "AliasConflict", message: "Alias already exists for this user." });
      return;
    }
    req.log.error({ err }, "update alias failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update alias." });
  }
});

router.delete("/navigation/aliases/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const row = await aliases.deleteAlias(userId, id);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Alias not found." });
    return;
  }
  res.json({ ok: true });
});

// ─── Preferences ────────────────────────────────────────────────────────────

const preferenceInputSchema = z.object({
  preferredProvider: z.enum(PROVIDERS).optional(),
  fallbackProvider: z.enum(PROVIDERS).optional(),
  travelMode: z.enum(TRAVEL_MODES).optional(),
});

router.get("/navigation/preference", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const pref = await getPreference(userId);
  res.json({ preference: pref });
});

router.put("/navigation/preference", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = preferenceInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const pref = await upsertPreference(userId, parsed.data);
  res.json({ preference: pref });
});

// ─── History ────────────────────────────────────────────────────────────────

const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

router.get("/navigation/history", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const q = historyQuerySchema.safeParse(req.query);
  if (!q.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(q.error) });
    return;
  }
  const rows = await listHistory(userId, q.data.limit ?? 50);
  res.json({ history: rows });
});

// ─── Navigate (main orchestrator) ───────────────────────────────────────────

const navigateInputSchema = z
  .object({
    address: z.string().max(2000).nullable().optional(),
    savedLocationId: z.string().uuid().nullable().optional(),
    alias: z.string().max(128).nullable().optional(),
    useNextEvent: z.boolean().optional(),
    useFamilyPickup: z.boolean().optional(),
    useDoordashPickup: z.boolean().optional(),
    filterTitle: z.string().max(255).nullable().optional(),
    providerOverride: z.enum(PROVIDERS).nullable().optional(),
  })
  .refine(
    (d) =>
      Boolean(
        d.address ||
          d.savedLocationId ||
          d.alias ||
          d.useNextEvent ||
          d.useFamilyPickup ||
          d.useDoordashPickup,
      ),
    { message: "At least one destination source is required." },
  );

router.post("/navigation/navigate", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = navigateInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const result = await navigate(userId, {
    ...parsed.data,
    providerOverride: (parsed.data.providerOverride ?? null) as NavProvider | null,
  });
  res.json(result);
});

export default router;
