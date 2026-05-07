import {
  db,
  mealPlansTable,
  mealPlanEntriesTable,
  recipesTable,
  type MealPlan,
  type MealPlanEntry,
  type Source,
} from "@workspace/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { recordSyncEventSilent } from "../sync/syncEventService";

export interface MealPlanEntryWithRecipe extends MealPlanEntry {
  recipeName: string | null;
}

async function getOrCreatePlanForWeek(
  userId: string,
  weekStart: string,
  source: Source = "web",
): Promise<MealPlan> {
  const [existing] = await db
    .select()
    .from(mealPlansTable)
    .where(
      and(
        eq(mealPlansTable.userId, userId),
        eq(mealPlansTable.weekStart, weekStart),
        isNull(mealPlansTable.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing;
  const [created] = await db
    .insert(mealPlansTable)
    .values({
      userId,
      name: `Week of ${weekStart}`,
      weekStart,
      source,
    })
    .returning();
  return created!;
}

export async function getMealPlanForWeek(
  userId: string,
  weekStart: string,
): Promise<{ planId: string; weekStart: string; entries: MealPlanEntryWithRecipe[] }> {
  const plan = await getOrCreatePlanForWeek(userId, weekStart);
  const rows = await db
    .select({
      entry: mealPlanEntriesTable,
      recipeName: recipesTable.name,
    })
    .from(mealPlanEntriesTable)
    .leftJoin(recipesTable, eq(recipesTable.id, mealPlanEntriesTable.recipeId))
    .where(
      and(
        eq(mealPlanEntriesTable.userId, userId),
        eq(mealPlanEntriesTable.mealPlanId, plan.id),
        isNull(mealPlanEntriesTable.deletedAt),
      ),
    )
    .orderBy(asc(mealPlanEntriesTable.scheduledDate), asc(mealPlanEntriesTable.mealType));
  const entries: MealPlanEntryWithRecipe[] = rows.map((r) => ({
    ...r.entry,
    recipeName: r.recipeName ?? null,
  }));
  return { planId: plan.id, weekStart: plan.weekStart, entries };
}

export interface UpsertEntryInput {
  weekStart: string;
  scheduledDate: string;
  mealType: string;
  recipeId?: string | null;
  recipeName?: string | null;
  servings?: number;
  notes?: string | null;
}

export async function upsertMealPlanEntry(
  userId: string,
  input: UpsertEntryInput,
  source: Source = "web",
): Promise<MealPlanEntryWithRecipe> {
  const plan = await getOrCreatePlanForWeek(userId, input.weekStart, source);

  // Find an existing entry for this slot (date + mealType)
  const [existing] = await db
    .select()
    .from(mealPlanEntriesTable)
    .where(
      and(
        eq(mealPlanEntriesTable.userId, userId),
        eq(mealPlanEntriesTable.mealPlanId, plan.id),
        eq(mealPlanEntriesTable.scheduledDate, input.scheduledDate),
        eq(mealPlanEntriesTable.mealType, input.mealType),
        isNull(mealPlanEntriesTable.deletedAt),
      ),
    )
    .limit(1);

  // The free-text label (recipeName when no recipeId) is stored in `notes`
  // prefixed with `label: ` so we can round-trip it without a new column.
  const labelLine = !input.recipeId && input.recipeName ? `label: ${input.recipeName}` : null;
  const userNotes = input.notes ?? null;
  const combinedNotes = [labelLine, userNotes].filter(Boolean).join("\n") || null;

  let row: MealPlanEntry;
  if (existing) {
    [row] = await db
      .update(mealPlanEntriesTable)
      .set({
        recipeId: input.recipeId ?? null,
        servings: input.servings ?? existing.servings,
        notes: combinedNotes,
        updatedAt: new Date(),
        source,
      })
      .where(eq(mealPlanEntriesTable.id, existing.id))
      .returning()
      .then((r) => r as MealPlanEntry[]);
  } else {
    [row] = await db
      .insert(mealPlanEntriesTable)
      .values({
        userId,
        mealPlanId: plan.id,
        recipeId: input.recipeId ?? null,
        scheduledDate: input.scheduledDate,
        mealType: input.mealType,
        servings: input.servings ?? 1,
        notes: combinedNotes,
        source,
      })
      .returning();
  }

  recordSyncEventSilent({
    userId,
    objectType: "meal_plan_entry",
    objectId: row.id,
    operation: existing ? "update" : "create",
    payload: {
      scheduledDate: row.scheduledDate,
      mealType: row.mealType,
      recipeId: row.recipeId,
    },
    source,
  });

  let recipeName: string | null = null;
  if (row.recipeId) {
    const [r] = await db
      .select({ name: recipesTable.name })
      .from(recipesTable)
      .where(eq(recipesTable.id, row.recipeId))
      .limit(1);
    recipeName = r?.name ?? null;
  } else if (input.recipeName) {
    recipeName = input.recipeName;
  }
  return { ...row, recipeName };
}

export async function deleteMealPlanEntry(
  userId: string,
  id: string,
  source: Source = "web",
): Promise<boolean> {
  const [row] = await db
    .update(mealPlanEntriesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(mealPlanEntriesTable.id, id),
        eq(mealPlanEntriesTable.userId, userId),
        isNull(mealPlanEntriesTable.deletedAt),
      ),
    )
    .returning({ id: mealPlanEntriesTable.id });
  if (!row) return false;
  recordSyncEventSilent({
    userId,
    objectType: "meal_plan_entry",
    objectId: id,
    operation: "delete",
    source,
  });
  return true;
}
