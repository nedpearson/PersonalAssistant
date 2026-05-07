import { Router, type IRouter, type Response } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  createRecipe,
  listRecipes,
  getRecipe,
  deleteRecipe,
} from "../services/meals/recipeService";
import {
  getMissingForRecipe,
  getMissingCountsForRecipeIds,
  pushMissingToGroceries,
  pushMissingToGroceriesBulk,
  pushMissingToDoordash,
  pushMissingToDoordashBulk,
} from "../services/meals/missingIngredientsService";
import { runMealAgent } from "../services/meals/mealActionAgent";
import { orderSimilarMeal } from "../services/meals/orderSimilarService";
import {
  listMealPlans,
  getMealPlanWithEntries,
  createMealPlan,
  updateMealPlan,
  deleteMealPlan,
  listMealPlanEntries,
  createMealPlanEntry,
  updateMealPlanEntry,
  deleteMealPlanEntry,
} from "../services/meals/mealPlanService";
import {
  listMealPreferences,
  createMealPreference,
  deleteMealPreference,
} from "../services/meals/mealPreferencesService";
import {
  listPantryStaples,
  recordPantryStaples,
  forgetPantryStaple,
  forgetStapleQuantity,
  clearSkippedStapleFromActiveDrafts,
} from "../services/personalization/pantryStaplesService";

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

const createRecipeBody = z.object({
  name: z.string().min(1),
  description: z.string().nullable().optional(),
  instructions: z.string().nullable().optional(),
  servings: z.number().int().positive().optional(),
  prepMinutes: z.number().int().nonnegative().nullable().optional(),
  cookMinutes: z.number().int().nonnegative().nullable().optional(),
  category: z.string().max(64).nullable().optional(),
  sourceUrl: z.string().url().nullable().optional(),
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1),
        quantity: z.number().positive().optional(),
        unit: z.string().nullable().optional(),
        notes: z.string().nullable().optional(),
      }),
    )
    .optional(),
});

router.get("/meals/recipes", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.userId;
  const ingredient = typeof req.query.ingredient === "string" ? req.query.ingredient : undefined;
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
  const recipes = await listRecipes(userId, {
    ingredient,
    category,
    limit: Number.isFinite(limit) ? limit : undefined,
  });
  res.json({ recipes });
});

router.post("/meals/recipes", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createRecipeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const recipe = await createRecipe(req.userId, parsed.data, "web");
  res.status(201).json({ recipe });
});

router.get("/meals/recipes/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const recipe = await getRecipe(req.userId, id);
  if (!recipe) {
    res.status(404).json({ error: "NotFound", message: "Recipe not found." });
    return;
  }
  res.json({ recipe });
});

router.delete("/meals/recipes/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const ok = await deleteRecipe(req.userId, id);
  if (!ok) {
    res.status(404).json({ error: "NotFound", message: "Recipe not found." });
    return;
  }
  res.json({ deleted: true });
});

router.get("/meals/recipes/:id/missing-ingredients", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const data = await getMissingForRecipe(req.userId, id);
  if (!data) {
    res.status(404).json({ error: "NotFound", message: "Recipe not found." });
    return;
  }
  res.json({ recipeId: id, recipeName: data.recipe.name, missing: data.missing });
});

const missingCountsBody = z.object({
  recipeIds: z.array(z.string().uuid()).max(500),
});

router.post("/meals/missing-counts", requireAuth, async (req: AuthRequest, res) => {
  const parsed = missingCountsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const counts = await getMissingCountsForRecipeIds(req.userId, parsed.data.recipeIds);
  res.json({ counts });
});

const pushBody = z.object({
  recipeId: z.string().uuid(),
  deliveryAddress: z.string().nullable().optional(),
  onlyNames: z.array(z.string()).optional(),
  recordSkippedAsStaples: z.boolean().optional(),
});

router.get("/meals/pantry-staples", requireAuth, async (req: AuthRequest, res) => {
  const staples = await listPantryStaples(req.userId);
  res.json({ staples });
});

const addStapleBody = z.object({
  name: z.string().min(1).max(64),
  source: z.enum(["web", "mobile", "siri", "ai", "system"]).optional(),
});

router.post("/meals/pantry-staples", requireAuth, async (req: AuthRequest, res) => {
  const parsed = addStapleBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  await recordPantryStaples(req.userId, [parsed.data.name], {
    source: "explicit",
    rowSource: parsed.data.source ?? "web",
  });
  const staples = await listPantryStaples(req.userId);
  res.status(201).json({ staples });
});

router.delete("/meals/pantry-staples/:name", requireAuth, async (req: AuthRequest, res) => {
  const raw = typeof req.params.name === "string" ? req.params.name : "";
  if (!raw) {
    res.status(422).json({ error: "ValidationError", message: "Missing name." });
    return;
  }
  await forgetPantryStaple(req.userId, raw);
  await forgetStapleQuantity(req.userId, raw);
  await clearSkippedStapleFromActiveDrafts(req.userId, raw);
  const staples = await listPantryStaples(req.userId);
  res.json({ staples });
});

router.delete("/meals/pantry-staples/:name/quantity", requireAuth, async (req: AuthRequest, res) => {
  const raw = typeof req.params.name === "string" ? req.params.name : "";
  if (!raw) {
    res.status(422).json({ error: "ValidationError", message: "Missing name." });
    return;
  }
  await forgetStapleQuantity(req.userId, raw);
  const staples = await listPantryStaples(req.userId);
  res.json({ staples });
});

router.post("/meals/missing-to-groceries", requireAuth, async (req: AuthRequest, res) => {
  const parsed = pushBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await pushMissingToGroceries(req.userId, parsed.data.recipeId, "web", {
    onlyNames: parsed.data.onlyNames ?? null,
    recordSkippedAsStaples: parsed.data.recordSkippedAsStaples ?? false,
  });
  if (!result) {
    res.status(404).json({ error: "NotFound", message: "Recipe not found." });
    return;
  }
  res.status(201).json(result);
});

const bulkPushBody = z.object({
  recipeIds: z.array(z.string().uuid()).max(100),
});

router.post("/meals/missing-to-groceries/bulk", requireAuth, async (req: AuthRequest, res) => {
  const parsed = bulkPushBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const result = await pushMissingToGroceriesBulk(req.userId, parsed.data.recipeIds, "web");
  res.status(201).json(result);
});

router.post("/meals/missing-to-doordash", requireAuth, async (req: AuthRequest, res) => {
  const parsed = pushBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await pushMissingToDoordash(req.userId, parsed.data.recipeId, {
    deliveryAddress: parsed.data.deliveryAddress ?? null,
    source: "web",
    onlyNames: parsed.data.onlyNames ?? null,
    recordSkippedAsStaples: parsed.data.recordSkippedAsStaples ?? false,
  });
  if (!result) {
    res.status(404).json({ error: "NotFound", message: "Recipe not found." });
    return;
  }
  res.status(201).json(result);
});

const bulkDoordashBody = z.object({
  recipeIds: z.array(z.string().uuid()).max(100),
  deliveryAddress: z.string().nullable().optional(),
  onlyNames: z.array(z.string()).optional(),
  recordSkippedAsStaples: z.boolean().optional(),
});

router.post("/meals/missing-to-doordash/bulk", requireAuth, async (req: AuthRequest, res) => {
  const parsed = bulkDoordashBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const result = await pushMissingToDoordashBulk(req.userId, parsed.data.recipeIds, {
    deliveryAddress: parsed.data.deliveryAddress ?? null,
    source: "web",
    onlyNames: parsed.data.onlyNames ?? null,
    recordSkippedAsStaples: parsed.data.recordSkippedAsStaples ?? false,
  });
  res.status(201).json(result);
});

const suggestBody = z.object({
  text: z.string().optional(),
  ingredient: z.string().nullable().optional(),
  kidFriendly: z.boolean().optional(),
  maxBudgetCents: z.number().int().nonnegative().nullable().optional(),
  mealType: z.string().max(32).nullable().optional(),
});

router.post("/meals/suggest", requireAuth, async (req: AuthRequest, res) => {
  const parsed = suggestBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await runMealAgent(req.userId, parsed.data.text ?? "", {
    ingredient: parsed.data.ingredient ?? null,
    kidFriendly: parsed.data.kidFriendly,
    maxBudgetCents: parsed.data.maxBudgetCents ?? null,
    mealType: parsed.data.mealType ?? null,
  });
  res.json(result);
});

const orderSimilarBody = z.object({
  recipeId: z.string().uuid().nullable().optional(),
  recipePhrase: z.string().nullable().optional(),
  text: z.string().nullable().optional(),
  deliveryAddress: z.string().nullable().optional(),
  source: z.enum(["web", "mobile", "siri", "ai"]).optional(),
});

router.post("/meals/order-similar", requireAuth, async (req: AuthRequest, res) => {
  const parsed = orderSimilarBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await orderSimilarMeal(req.userId, {
    recipeId: parsed.data.recipeId ?? null,
    recipePhrase: parsed.data.recipePhrase ?? null,
    rawText: parsed.data.text ?? null,
    deliveryAddress: parsed.data.deliveryAddress ?? null,
    source: parsed.data.source ?? "web",
  });
  res.status(result.status === "draft" ? 201 : 200).json(result);
});

// ─── Meal Plans ───────────────────────────────────────────────────────────────

const createPlanBody = z.object({
  name: z.string().min(1),
  weekStart: z.string().min(1),
});

const updatePlanBody = z.object({
  name: z.string().min(1).optional(),
  weekStart: z.string().optional(),
});

const createEntryBody = z.object({
  recipeId: z.string().uuid().nullable().optional(),
  scheduledDate: z.string().min(1),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  servings: z.number().int().positive().optional(),
  notes: z.string().nullable().optional(),
});

const updateEntryBody = z.object({
  recipeId: z.string().uuid().nullable().optional(),
  scheduledDate: z.string().optional(),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]).optional(),
  servings: z.number().int().positive().optional(),
  notes: z.string().nullable().optional(),
});

const dualUuidParam = z.object({ id: z.string().uuid(), entryId: z.string().uuid() });

router.get("/meals/plans", requireAuth, async (req: AuthRequest, res) => {
  const plans = await listMealPlans(req.userId);
  res.json({ plans });
});

router.post("/meals/plans", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createPlanBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const plan = await createMealPlan(req.userId, parsed.data, "web");
  res.status(201).json({ plan });
});

router.get("/meals/plans/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const result = await getMealPlanWithEntries(req.userId, id);
  if (!result) {
    res.status(404).json({ error: "NotFound", message: "Meal plan not found." });
    return;
  }
  res.json(result);
});

router.patch("/meals/plans/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const parsed = updatePlanBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const plan = await updateMealPlan(req.userId, id, parsed.data, "web");
  if (!plan) {
    res.status(404).json({ error: "NotFound", message: "Meal plan not found." });
    return;
  }
  res.json({ plan });
});

router.delete("/meals/plans/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const ok = await deleteMealPlan(req.userId, id, "web");
  if (!ok) {
    res.status(404).json({ error: "NotFound", message: "Meal plan not found." });
    return;
  }
  res.json({ ok: true });
});

router.get("/meals/plans/:id/entries", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const entries = await listMealPlanEntries(req.userId, id);
  res.json({ entries });
});

router.post("/meals/plans/:id/entries", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const parsed = createEntryBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const entry = await createMealPlanEntry(req.userId, id, parsed.data, "web");
  res.status(201).json({ entry });
});

router.patch("/meals/plans/:id/entries/:entryId", requireAuth, async (req: AuthRequest, res) => {
  const p = dualUuidParam.safeParse(req.params);
  if (!p.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id(s)." });
    return;
  }
  const parsed = updateEntryBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const entry = await updateMealPlanEntry(req.userId, p.data.id, p.data.entryId, parsed.data, "web");
  if (!entry) {
    res.status(404).json({ error: "NotFound", message: "Entry not found." });
    return;
  }
  res.json({ entry });
});

router.delete("/meals/plans/:id/entries/:entryId", requireAuth, async (req: AuthRequest, res) => {
  const p = dualUuidParam.safeParse(req.params);
  if (!p.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id(s)." });
    return;
  }
  const ok = await deleteMealPlanEntry(req.userId, p.data.id, p.data.entryId, "web");
  if (!ok) {
    res.status(404).json({ error: "NotFound", message: "Entry not found." });
    return;
  }
  res.json({ ok: true });
});

// ─── Meal Preferences ─────────────────────────────────────────────────────────

const createPrefBody = z.object({
  label: z.string().min(1).max(64),
  value: z.string().min(1),
  severity: z.enum(["preference", "dislike", "allergy"]).optional(),
  familyMemberId: z.string().uuid().nullable().optional(),
});

router.get("/meals/preferences", requireAuth, async (req: AuthRequest, res) => {
  const preferences = await listMealPreferences(req.userId);
  res.json({ preferences });
});

router.post("/meals/preferences", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createPrefBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const preference = await createMealPreference(req.userId, parsed.data, "web");
  res.status(201).json({ preference });
});

router.delete("/meals/preferences/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const ok = await deleteMealPreference(req.userId, id, "web");
  if (!ok) {
    res.status(404).json({ error: "NotFound", message: "Preference not found." });
    return;
  }
  res.json({ ok: true });
});

export default router;
