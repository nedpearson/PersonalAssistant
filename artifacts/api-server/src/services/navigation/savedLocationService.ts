/**
 * CRUD for saved navigation locations (per-user address book for nav).
 */
import { db } from "@workspace/db";
import { savedLocationsTable } from "@workspace/db/schema";
import type { Source } from "@workspace/db";
import { and, desc, eq, isNull } from "drizzle-orm";

export interface SavedLocationInput {
  label: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  category?: string | null;
  isFavorite?: boolean;
  notes?: string | null;
}

export async function listSavedLocations(userId: string) {
  return db
    .select()
    .from(savedLocationsTable)
    .where(
      and(
        eq(savedLocationsTable.userId, userId),
        isNull(savedLocationsTable.deletedAt),
      ),
    )
    .orderBy(desc(savedLocationsTable.isFavorite), desc(savedLocationsTable.updatedAt));
}

export async function getSavedLocation(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(savedLocationsTable)
    .where(
      and(
        eq(savedLocationsTable.id, id),
        eq(savedLocationsTable.userId, userId),
        isNull(savedLocationsTable.deletedAt),
      ),
    );
  return row ?? null;
}

export async function createSavedLocation(
  userId: string,
  input: SavedLocationInput,
  source: Source = "web",
) {
  const [row] = await db
    .insert(savedLocationsTable)
    .values({
      userId,
      label: input.label,
      address: input.address,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      category: input.category ?? null,
      isFavorite: input.isFavorite ? 1 : 0,
      notes: input.notes ?? null,
      source,
    })
    .returning();
  return row;
}

export async function updateSavedLocation(
  userId: string,
  id: string,
  patch: Partial<SavedLocationInput>,
) {
  const [row] = await db
    .update(savedLocationsTable)
    .set({
      ...(patch.label !== undefined ? { label: patch.label } : {}),
      ...(patch.address !== undefined ? { address: patch.address } : {}),
      ...(patch.latitude !== undefined ? { latitude: patch.latitude } : {}),
      ...(patch.longitude !== undefined ? { longitude: patch.longitude } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.isFavorite !== undefined ? { isFavorite: patch.isFavorite ? 1 : 0 } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(savedLocationsTable.id, id),
        eq(savedLocationsTable.userId, userId),
        isNull(savedLocationsTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function deleteSavedLocation(userId: string, id: string) {
  const [row] = await db
    .update(savedLocationsTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(savedLocationsTable.id, id),
        eq(savedLocationsTable.userId, userId),
        isNull(savedLocationsTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}
