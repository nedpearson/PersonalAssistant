import {
  db,
  mealPlansTable,
  mealPlanEntriesTable,
  recipesTable,
  type MealPlan,
  type MealPlanEntry,
} from "@workspace/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { recordSyncEventSilent } from "../sync/syncEventService";

export type MealPlanEntryWithRecipe = MealPlanEntry & { recipeName: string | null };

export async function listMealPlans(userId: string): Promise<MealPlan[]> {
  return db
    .select()
    .from(mealPlansTable)
    .where(and(eq(mealPlansTable.userId, userId), isNull(mealPlansTable.deletedAt)))
    .orderBy(asc(mealPlansTable.weekStart));
}

export async function getMealPlan(userId: string, id: string): Promise<MealPlan | null> {
  const [row] = await db
    .select()
    .from(mealPlansTable)
    .where(and(eq(mealPlansTable.id, id), eq(mealPlansTable.userId, userId), isNull(mealPlansTable.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function getMealPlanWithEntries(
  userId: string,
  id: string,
): Promise<{ plan: MealPlan; entries: MealPlanEntryWithRecipe[] } | null> {
  const plan = await getMealPlan(userId, id);
  if (!plan) return null;
  const entries = await listMealPlanEntries(userId, id);
  return { plan, entries };
}

export async function listMealPlanEntries(
  userId: string,
  planId: string,
): Promise<MealPlanEntryWithRecipe[]> {
  const rows = await db
    .select({
      entry: mealPlanEntriesTable,
      recipeName: recipesTable.name,
    })
    .from(mealPlanEntriesTable)
    .leftJoin(recipesTable, eq(mealPlanEntriesTable.recipeId, recipesTable.id))
    .where(
      and(
        eq(mealPlanEntriesTable.mealPlanId, planId),
        eq(mealPlanEntriesTable.userId, userId),
        isNull(mealPlanEntriesTable.deletedAt),
      ),
    )
    .orderBy(asc(mealPlanEntriesTable.scheduledDate), asc(mealPlanEntriesTable.mealType));
  return rows.map((r) => ({ ...r.entry, recipeName: r.recipeName ?? null }));
}

export async function createMealPlan(
  userId: string,
  input: { name: string; weekStart: string },
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<MealPlan> {
  const [row] = await db
    .insert(mealPlansTable)
    .values({ userId, name: input.name, weekStart: input.weekStart, source })
    .returning();
  if (!row) throw new Error("failed to insert meal_plan");
  void recordSyncEventSilent({ userId, objectType: "meal_plan", objectId: row.id, operation: "create", source });
  return row;
}

export async function updateMealPlan(
  userId: string,
  id: string,
  input: { name?: string; weekStart?: string },
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<MealPlan | null> {
  const [row] = await db
    .update(mealPlansTable)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.weekStart !== undefined ? { weekStart: input.weekStart } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(mealPlansTable.id, id), eq(mealPlansTable.userId, userId), isNull(mealPlansTable.deletedAt)))
    .returning();
  if (!row) return null;
  void recordSyncEventSilent({ userId, objectType: "meal_plan", objectId: row.id, operation: "update", source });
  return row;
}

export async function deleteMealPlan(
  userId: string,
  id: string,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<boolean> {
  const [row] = await db
    .update(mealPlansTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(mealPlansTable.id, id), eq(mealPlansTable.userId, userId), isNull(mealPlansTable.deletedAt)))
    .returning({ id: mealPlansTable.id });
  if (!row) return false;
  void recordSyncEventSilent({ userId, objectType: "meal_plan", objectId: row.id, operation: "delete", source });
  return true;
}

export async function createMealPlanEntry(
  userId: string,
  planId: string,
  input: {
    recipeId?: string | null;
    scheduledDate: string;
    mealType: string;
    servings?: number;
    notes?: string | null;
  },
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<MealPlanEntryWithRecipe> {
  const [row] = await db
    .insert(mealPlanEntriesTable)
    .values({
      userId,
      mealPlanId: planId,
      recipeId: input.recipeId ?? null,
      scheduledDate: input.scheduledDate,
      mealType: input.mealType,
      servings: input.servings ?? 1,
      notes: input.notes ?? null,
      source,
    })
    .returning();
  if (!row) throw new Error("failed to insert meal_plan_entry");
  void recordSyncEventSilent({ userId, objectType: "meal_plan_entry", objectId: row.id, operation: "create", source });
  let recipeName: string | null = null;
  if (row.recipeId) {
    const [r] = await db.select({ name: recipesTable.name }).from(recipesTable).where(eq(recipesTable.id, row.recipeId)).limit(1);
    recipeName = r?.name ?? null;
  }
  return { ...row, recipeName };
}

export async function updateMealPlanEntry(
  userId: string,
  planId: string,
  entryId: string,
  input: {
    recipeId?: string | null;
    scheduledDate?: string;
    mealType?: string;
    servings?: number;
    notes?: string | null;
  },
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<MealPlanEntryWithRecipe | null> {
  const [row] = await db
    .update(mealPlanEntriesTable)
    .set({
      ...(input.recipeId !== undefined ? { recipeId: input.recipeId } : {}),
      ...(input.scheduledDate !== undefined ? { scheduledDate: input.scheduledDate } : {}),
      ...(input.mealType !== undefined ? { mealType: input.mealType } : {}),
      ...(input.servings !== undefined ? { servings: input.servings } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(mealPlanEntriesTable.id, entryId),
        eq(mealPlanEntriesTable.mealPlanId, planId),
        eq(mealPlanEntriesTable.userId, userId),
        isNull(mealPlanEntriesTable.deletedAt),
      ),
    )
    .returning();
  if (!row) return null;
  void recordSyncEventSilent({ userId, objectType: "meal_plan_entry", objectId: row.id, operation: "update", source });
  let recipeName: string | null = null;
  if (row.recipeId) {
    const [r] = await db.select({ name: recipesTable.name }).from(recipesTable).where(eq(recipesTable.id, row.recipeId)).limit(1);
    recipeName = r?.name ?? null;
  }
  return { ...row, recipeName };
}

export async function deleteMealPlanEntry(
  userId: string,
  planId: string,
  entryId: string,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<boolean> {
  const [row] = await db
    .update(mealPlanEntriesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(mealPlanEntriesTable.id, entryId),
        eq(mealPlanEntriesTable.mealPlanId, planId),
        eq(mealPlanEntriesTable.userId, userId),
        isNull(mealPlanEntriesTable.deletedAt),
      ),
    )
    .returning({ id: mealPlanEntriesTable.id });
  if (!row) return false;
  void recordSyncEventSilent({ userId, objectType: "meal_plan_entry", objectId: row.id, operation: "delete", source });
  return true;
}
