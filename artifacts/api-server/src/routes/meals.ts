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
  pushMissingToGroceries,
  pushMissingToDoordash,
} from "../services/meals/missingIngredientsService";
import { runMealAgent } from "../services/meals/mealActionAgent";
import { orderSimilarMeal } from "../services/meals/orderSimilarService";
import {
  getMealPlanForWeek,
  upsertMealPlanEntry,
  deleteMealPlanEntry,
  type MealPlanEntryWithRecipe,
} from "../services/meals/mealPlanService";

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

const pushBody = z.object({ recipeId: z.string().uuid(), deliveryAddress: z.string().nullable().optional() });

router.post("/meals/missing-to-groceries", requireAuth, async (req: AuthRequest, res) => {
  const parsed = pushBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await pushMissingToGroceries(req.userId, parsed.data.recipeId, "web");
  if (!result) {
    res.status(404).json({ error: "NotFound", message: "Recipe not found." });
    return;
  }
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
  });
  if (!result) {
    res.status(404).json({ error: "NotFound", message: "Recipe not found." });
    return;
  }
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

// ─── Meal plans ────────────────────────────────────────────────────────────

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const mealTypeEnum = z.enum(["breakfast", "lunch", "dinner", "snack"]);

const planQuerySchema = z.object({ weekStart: dateString });

const upsertEntrySchema = z.object({
  weekStart: dateString,
  scheduledDate: dateString,
  mealType: mealTypeEnum,
  recipeId: z.string().uuid().nullable().optional(),
  recipeName: z.string().max(255).nullable().optional(),
  servings: z.number().int().min(1).max(50).optional(),
  notes: z.string().max(1000).nullable().optional(),
});

function serializeEntry(e: MealPlanEntryWithRecipe) {
  return {
    id: e.id,
    mealPlanId: e.mealPlanId,
    recipeId: e.recipeId,
    recipeName: e.recipeName,
    scheduledDate: e.scheduledDate,
    mealType: e.mealType,
    servings: e.servings,
    notes: e.notes,
  };
}

router.get("/meals/plans", requireAuth, async (req: AuthRequest, res) => {
  const parsed = planQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const data = await getMealPlanForWeek(req.userId, parsed.data.weekStart);
    res.json({
      planId: data.planId,
      weekStart: data.weekStart,
      entries: data.entries.map(serializeEntry),
    });
  } catch (err) {
    req.log.error({ err }, "get meal plan failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get meal plan" });
  }
});

router.post("/meals/plans/entries", requireAuth, async (req: AuthRequest, res) => {
  const parsed = upsertEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const entry = await upsertMealPlanEntry(req.userId, parsed.data);
    res.status(201).json({ entry: serializeEntry(entry) });
  } catch (err) {
    req.log.error({ err }, "upsert meal plan entry failed");
    res.status(500).json({ error: "InternalError", message: "Failed to save meal plan entry" });
  }
});

router.delete("/meals/plans/entries/:id", requireAuth, async (req: AuthRequest, res) => {
  const idParsed = z.string().uuid().safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(422).json({ error: "InvalidParam", message: "id must be a UUID" });
    return;
  }
  try {
    const ok = await deleteMealPlanEntry(req.userId, idParsed.data);
    if (!ok) {
      res.status(404).json({ error: "NotFound", message: "Entry not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "delete meal plan entry failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete entry" });
  }
});

export default router;
