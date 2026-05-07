import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listGroceryLists,
  createGroceryList,
  getGroceryList,
  getGroceryListWithItems,
  updateGroceryList,
  deleteGroceryList,
  repeatLastWeek,
  clearPurchasedItems,
  listGroceryItems,
  createGroceryItem,
  getGroceryItem,
  updateGroceryItem,
  toggleGroceryItem,
  deleteGroceryItem,
  listFrequentItems,
  listGroceryCategories,
  createGroceryCategory,
  updateGroceryCategory,
  deleteGroceryCategory,
  getOrCreateDefaultList,
} from "../services/groceryService";
import {
  listGroceryTemplates,
  createGroceryTemplate,
  getGroceryTemplate,
  getGroceryTemplateWithItems,
  updateGroceryTemplate,
  deleteGroceryTemplate,
  applyGroceryTemplate,
  listGroceryTemplateItems,
  addGroceryTemplateItem,
  updateGroceryTemplateItem,
  deleteGroceryTemplateItem,
} from "../services/groceryTemplateService";
import { parseGroceryPhrase } from "../services/voice/groceryParserService";
import { runGroceryAgent } from "../services/voice/groceryAgent";

const router: IRouter = Router();

// ─── Voice / parser endpoints ───────────────────────────────────────────────

const parsePhraseSchema = z.object({
  text: z.string().min(1).max(2000),
  apply: z.boolean().optional(),
});

router.post("/grocery/parse", requireAuth, async (req, res) => {
  const auth = req as AuthRequest;
  const userId = auth.userId;
  const parsedBody = parsePhraseSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(422).json({ error: "ValidationError", message: parsedBody.error.message });
  }
  const phrase = await parseGroceryPhrase(parsedBody.data.text);
  if (!parsedBody.data.apply) {
    return res.json({ parsed: phrase, applied: false });
  }
  const result = await runGroceryAgent(userId, parsedBody.data.text, phrase);
  return res.json({ parsed: phrase, applied: true, result });
});

// ─── Schemas ──────────────────────────────────────────────────────────────────

const createListSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  isDefault: z.boolean().optional(),
  storePreference: z.string().max(128).optional(),
  color: z.string().max(32).optional(),
});

const updateListSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).nullable().optional(),
  isDefault: z.boolean().optional(),
  storePreference: z.string().max(128).nullable().optional(),
  color: z.string().max(32).nullable().optional(),
});

const createItemSchema = z.object({
  listId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(500),
  quantity: z.number().positive().optional(),
  unit: z.string().max(32).optional(),
  notes: z.string().max(2000).optional(),
  storePreference: z.string().max(128).optional(),
  isFavorite: z.boolean().optional(),
  mealGenerated: z.boolean().optional(),
  fridgeScanGenerated: z.boolean().optional(),
  doorDashReady: z.boolean().optional(),
});

const updateItemSchema = z.object({
  listId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(500).optional(),
  quantity: z.number().positive().optional(),
  unit: z.string().max(32).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  storePreference: z.string().max(128).nullable().optional(),
  purchased: z.boolean().optional(),
  isFavorite: z.boolean().optional(),
  mealGenerated: z.boolean().optional(),
  fridgeScanGenerated: z.boolean().optional(),
  doorDashReady: z.boolean().optional(),
});

const listItemsQuerySchema = z.object({
  listId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  purchased: z.enum(["true", "false"]).optional(),
  favorite: z.enum(["true", "false"]).optional(),
  mealGenerated: z.enum(["true", "false"]).optional(),
  doorDashReady: z.enum(["true", "false"]).optional(),
});

const createCategorySchema = z.object({
  name: z.string().min(1).max(96),
  sortOrder: z.number().int().optional(),
  icon: z.string().max(32).optional(),
  color: z.string().max(32).optional(),
});

const updateCategorySchema = z.object({
  name: z.string().min(1).max(96).optional(),
  sortOrder: z.number().int().optional(),
  icon: z.string().max(32).nullable().optional(),
  color: z.string().max(32).nullable().optional(),
});

const createTemplateSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
});

const updateTemplateSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).nullable().optional(),
});

const createTemplateItemSchema = z.object({
  categoryId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(500),
  quantity: z.number().positive().optional(),
  unit: z.string().max(32).optional(),
  sortOrder: z.number().int().optional(),
});

const updateTemplateItemSchema = z.object({
  categoryId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(500).optional(),
  quantity: z.number().positive().optional(),
  unit: z.string().max(32).nullable().optional(),
  sortOrder: z.number().int().optional(),
});

const applyTemplateSchema = z.object({
  listId: z.string().uuid().nullable().optional(),
  skipDuplicates: z.boolean().optional(),
});

// ─── Grocery Lists ────────────────────────────────────────────────────────────

router.get("/grocery/lists", requireAuth, async (req, res) => {
  try {
    const lists = await listGroceryLists((req as AuthRequest).userId);
    res.json({ lists });
  } catch (err) {
    req.log.error(err, "listGroceryLists failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list grocery lists" });
  }
});

router.post("/grocery/lists", requireAuth, async (req, res) => {
  const parsed = createListSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const list = await createGroceryList((req as AuthRequest).userId, parsed.data);
    res.status(201).json({ list });
  } catch (err) {
    req.log.error(err, "createGroceryList failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create grocery list" });
  }
});

router.get("/grocery/lists/:id", requireAuth, async (req, res) => {
  try {
    const result = await getGroceryListWithItems((req as AuthRequest).userId, String(req.params.id));
    if (!result) {
      res.status(404).json({ error: "NotFound", message: "List not found" });
      return;
    }
    res.json(result);
  } catch (err) {
    req.log.error(err, "getGroceryList failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get grocery list" });
  }
});

router.patch("/grocery/lists/:id", requireAuth, async (req, res) => {
  const parsed = updateListSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const list = await updateGroceryList((req as AuthRequest).userId, String(req.params.id), parsed.data);
    if (!list) {
      res.status(404).json({ error: "NotFound", message: "List not found" });
      return;
    }
    res.json({ list });
  } catch (err) {
    req.log.error(err, "updateGroceryList failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update grocery list" });
  }
});

router.delete("/grocery/lists/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteGroceryList((req as AuthRequest).userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "List not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error(err, "deleteGroceryList failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete grocery list" });
  }
});

router.get("/grocery/lists/:id/items", requireAuth, async (req, res) => {
  const parsed = listItemsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const items = await listGroceryItems((req as AuthRequest).userId, {
      listId: String(req.params.id),
      categoryId: parsed.data.categoryId,
      purchased: parsed.data.purchased !== undefined ? parsed.data.purchased === "true" : undefined,
    });
    res.json({ items });
  } catch (err) {
    req.log.error(err, "listGroceryListItems failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list items" });
  }
});

router.post("/grocery/lists/:id/items", requireAuth, async (req, res) => {
  const parsed = createItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const item = await createGroceryItem((req as AuthRequest).userId, {
      ...parsed.data,
      listId: String(req.params.id),
    });
    res.status(201).json({ item });
  } catch (err) {
    req.log.error(err, "addGroceryListItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to add item" });
  }
});

router.post("/grocery/lists/:id/repeat-last-week", requireAuth, async (req, res) => {
  try {
    const result = await repeatLastWeek((req as AuthRequest).userId, String(req.params.id));
    res.json(result);
  } catch (err) {
    req.log.error(err, "repeatLastWeek failed");
    res.status(500).json({ error: "InternalError", message: "Failed to repeat last week" });
  }
});

router.post("/grocery/lists/:id/clear-purchased", requireAuth, async (req, res) => {
  try {
    const result = await clearPurchasedItems((req as AuthRequest).userId, String(req.params.id));
    res.json(result);
  } catch (err) {
    req.log.error(err, "clearPurchasedItems failed");
    res.status(500).json({ error: "InternalError", message: "Failed to clear purchased items" });
  }
});

// ─── Grocery Items ────────────────────────────────────────────────────────────

router.get("/grocery/items", requireAuth, async (req, res) => {
  const parsed = listItemsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const d = parsed.data;
    const items = await listGroceryItems((req as AuthRequest).userId, {
      listId: d.listId,
      categoryId: d.categoryId,
      purchased: d.purchased !== undefined ? d.purchased === "true" : undefined,
      favorite: d.favorite !== undefined ? d.favorite === "true" : undefined,
      mealGenerated: d.mealGenerated !== undefined ? d.mealGenerated === "true" : undefined,
      doorDashReady: d.doorDashReady !== undefined ? d.doorDashReady === "true" : undefined,
    });
    res.json({ items });
  } catch (err) {
    req.log.error(err, "listGroceryItems failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list grocery items" });
  }
});

router.post("/grocery/items", requireAuth, async (req, res) => {
  const parsed = createItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const userId = (req as AuthRequest).userId;
    let data = parsed.data;
    if (!data.listId) {
      const defaultList = await getOrCreateDefaultList(userId);
      data = { ...data, listId: defaultList.id };
    }
    const item = await createGroceryItem(userId, data);
    res.status(201).json({ item });
  } catch (err) {
    req.log.error(err, "createGroceryItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create grocery item" });
  }
});

router.get("/grocery/items/:id", requireAuth, async (req, res) => {
  try {
    const item = await getGroceryItem((req as AuthRequest).userId, String(req.params.id));
    if (!item) {
      res.status(404).json({ error: "NotFound", message: "Item not found" });
      return;
    }
    res.json({ item });
  } catch (err) {
    req.log.error(err, "getGroceryItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get grocery item" });
  }
});

router.patch("/grocery/items/:id", requireAuth, async (req, res) => {
  const parsed = updateItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const item = await updateGroceryItem((req as AuthRequest).userId, String(req.params.id), parsed.data);
    if (!item) {
      res.status(404).json({ error: "NotFound", message: "Item not found" });
      return;
    }
    res.json({ item });
  } catch (err) {
    req.log.error(err, "updateGroceryItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update grocery item" });
  }
});

router.delete("/grocery/items/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteGroceryItem((req as AuthRequest).userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "Item not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error(err, "deleteGroceryItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete grocery item" });
  }
});

router.post("/grocery/items/:id/toggle", requireAuth, async (req, res) => {
  try {
    const item = await toggleGroceryItem((req as AuthRequest).userId, String(req.params.id));
    if (!item) {
      res.status(404).json({ error: "NotFound", message: "Item not found" });
      return;
    }
    res.json({ item });
  } catch (err) {
    req.log.error(err, "toggleGroceryItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to toggle grocery item" });
  }
});

// ─── Frequent Items ───────────────────────────────────────────────────────────

router.get("/grocery/frequent", requireAuth, async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 20, 50);
    const items = await listFrequentItems((req as AuthRequest).userId, limit);
    res.json({ items });
  } catch (err) {
    req.log.error(err, "listFrequentItems failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list frequent items" });
  }
});

// ─── Grocery Categories ───────────────────────────────────────────────────────

router.get("/grocery/categories", requireAuth, async (req, res) => {
  try {
    const categories = await listGroceryCategories((req as AuthRequest).userId);
    res.json({ categories });
  } catch (err) {
    req.log.error(err, "listGroceryCategories failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list categories" });
  }
});

router.post("/grocery/categories", requireAuth, async (req, res) => {
  const parsed = createCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const category = await createGroceryCategory((req as AuthRequest).userId, parsed.data);
    res.status(201).json({ category });
  } catch (err) {
    req.log.error(err, "createGroceryCategory failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create category" });
  }
});

router.patch("/grocery/categories/:id", requireAuth, async (req, res) => {
  const parsed = updateCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const category = await updateGroceryCategory((req as AuthRequest).userId, String(req.params.id), parsed.data);
    if (!category) {
      res.status(404).json({ error: "NotFound", message: "Category not found" });
      return;
    }
    res.json({ category });
  } catch (err) {
    req.log.error(err, "updateGroceryCategory failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update category" });
  }
});

router.delete("/grocery/categories/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteGroceryCategory((req as AuthRequest).userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "Category not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error(err, "deleteGroceryCategory failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete category" });
  }
});

// ─── Grocery Templates ────────────────────────────────────────────────────────

router.get("/grocery/templates", requireAuth, async (req, res) => {
  try {
    const templates = await listGroceryTemplates((req as AuthRequest).userId);
    res.json({ templates });
  } catch (err) {
    req.log.error(err, "listGroceryTemplates failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list templates" });
  }
});

router.post("/grocery/templates", requireAuth, async (req, res) => {
  const parsed = createTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const template = await createGroceryTemplate((req as AuthRequest).userId, parsed.data);
    res.status(201).json({ template });
  } catch (err) {
    req.log.error(err, "createGroceryTemplate failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create template" });
  }
});

router.get("/grocery/templates/:id", requireAuth, async (req, res) => {
  try {
    const result = await getGroceryTemplateWithItems((req as AuthRequest).userId, String(req.params.id));
    if (!result) {
      res.status(404).json({ error: "NotFound", message: "Template not found" });
      return;
    }
    res.json(result);
  } catch (err) {
    req.log.error(err, "getGroceryTemplate failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get template" });
  }
});

router.patch("/grocery/templates/:id", requireAuth, async (req, res) => {
  const parsed = updateTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const template = await updateGroceryTemplate((req as AuthRequest).userId, String(req.params.id), parsed.data);
    if (!template) {
      res.status(404).json({ error: "NotFound", message: "Template not found" });
      return;
    }
    res.json({ template });
  } catch (err) {
    req.log.error(err, "updateGroceryTemplate failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update template" });
  }
});

router.delete("/grocery/templates/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteGroceryTemplate((req as AuthRequest).userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "Template not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error(err, "deleteGroceryTemplate failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete template" });
  }
});

router.post("/grocery/templates/:id/apply", requireAuth, async (req, res) => {
  const parsed = applyTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const userId = (req as AuthRequest).userId;
    let listId = parsed.data.listId ?? null;
    if (!listId) {
      const defaultList = await getOrCreateDefaultList(userId);
      listId = defaultList.id;
    }
    const result = await applyGroceryTemplate(userId, String(req.params.id), listId, parsed.data.skipDuplicates ?? true);
    if (!result) {
      res.status(404).json({ error: "NotFound", message: "Template not found" });
      return;
    }
    res.json(result);
  } catch (err) {
    req.log.error(err, "applyGroceryTemplate failed");
    res.status(500).json({ error: "InternalError", message: "Failed to apply template" });
  }
});

router.get("/grocery/templates/:id/items", requireAuth, async (req, res) => {
  try {
    const items = await listGroceryTemplateItems((req as AuthRequest).userId, String(req.params.id));
    res.json({ items });
  } catch (err) {
    req.log.error(err, "listGroceryTemplateItems failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list template items" });
  }
});

router.post("/grocery/templates/:id/items", requireAuth, async (req, res) => {
  const parsed = createTemplateItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const item = await addGroceryTemplateItem((req as AuthRequest).userId, String(req.params.id), parsed.data);
    res.status(201).json({ item });
  } catch (err) {
    req.log.error(err, "addGroceryTemplateItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to add template item" });
  }
});

router.patch("/grocery/templates/:id/items/:itemId", requireAuth, async (req, res) => {
  const parsed = updateTemplateItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const item = await updateGroceryTemplateItem(
      (req as AuthRequest).userId,
      String(req.params.id),
      String(req.params.itemId),
      parsed.data,
    );
    if (!item) {
      res.status(404).json({ error: "NotFound", message: "Template item not found" });
      return;
    }
    res.json({ item });
  } catch (err) {
    req.log.error(err, "updateGroceryTemplateItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update template item" });
  }
});

router.delete("/grocery/templates/:id/items/:itemId", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteGroceryTemplateItem(
      (req as AuthRequest).userId,
      String(req.params.id),
      String(req.params.itemId),
    );
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "Template item not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error(err, "deleteGroceryTemplateItem failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete template item" });
  }
});

export default router;
