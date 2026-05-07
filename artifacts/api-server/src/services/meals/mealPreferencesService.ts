import {
  db,
  mealPreferencesTable,
  type MealPreference,
} from "@workspace/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { recordSyncEventSilent } from "../sync/syncEventService";

export async function listMealPreferences(userId: string): Promise<MealPreference[]> {
  return db
    .select()
    .from(mealPreferencesTable)
    .where(and(eq(mealPreferencesTable.userId, userId), isNull(mealPreferencesTable.deletedAt)))
    .orderBy(asc(mealPreferencesTable.label));
}

export async function createMealPreference(
  userId: string,
  input: {
    label: string;
    value: string;
    severity?: string;
    familyMemberId?: string | null;
  },
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<MealPreference> {
  const [row] = await db
    .insert(mealPreferencesTable)
    .values({
      userId,
      label: input.label,
      value: input.value,
      severity: input.severity ?? "preference",
      familyMemberId: input.familyMemberId ?? null,
      source,
    })
    .returning();
  if (!row) throw new Error("failed to insert meal_preference");
  void recordSyncEventSilent({
    userId,
    objectType: "meal_preference",
    objectId: row.id,
    operation: "create",
    source,
  });
  return row;
}

export async function deleteMealPreference(
  userId: string,
  id: string,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<boolean> {
  const [row] = await db
    .update(mealPreferencesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(mealPreferencesTable.id, id),
        eq(mealPreferencesTable.userId, userId),
        isNull(mealPreferencesTable.deletedAt),
      ),
    )
    .returning({ id: mealPreferencesTable.id });
  if (!row) return false;
  void recordSyncEventSilent({
    userId,
    objectType: "meal_preference",
    objectId: row.id,
    operation: "delete",
    source,
  });
  return true;
}
