/**
 * Aliases like "school", "Jack's practice", "home" → resolve to a saved
 * location or a free-form address. Aliases are user-scoped and unique by
 * normalized name (lowercase trim).
 */
import { db } from "@workspace/db";
import { locationAliasesTable, savedLocationsTable } from "@workspace/db/schema";
import type { Source } from "@workspace/db";
import { and, eq, isNull } from "drizzle-orm";

export interface AliasInput {
  alias: string;
  savedLocationId?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export function normalizeAlias(alias: string): string {
  return alias.trim().toLowerCase().replace(/\s+/g, " ");
}

export async function listAliases(userId: string) {
  return db
    .select()
    .from(locationAliasesTable)
    .where(
      and(
        eq(locationAliasesTable.userId, userId),
        isNull(locationAliasesTable.deletedAt),
      ),
    );
}

export async function findAliasByName(userId: string, alias: string) {
  const normalized = normalizeAlias(alias);
  const [row] = await db
    .select()
    .from(locationAliasesTable)
    .where(
      and(
        eq(locationAliasesTable.userId, userId),
        eq(locationAliasesTable.aliasNormalized, normalized),
        isNull(locationAliasesTable.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function createAlias(
  userId: string,
  input: AliasInput,
  source: Source = "web",
) {
  // If only savedLocationId is given, hydrate address/coords from saved row.
  let { address, latitude, longitude } = input;
  if (input.savedLocationId && !address) {
    const [saved] = await db
      .select()
      .from(savedLocationsTable)
      .where(
        and(
          eq(savedLocationsTable.id, input.savedLocationId),
          eq(savedLocationsTable.userId, userId),
          isNull(savedLocationsTable.deletedAt),
        ),
      )
      .limit(1);
    if (saved) {
      address = saved.address;
      latitude = latitude ?? saved.latitude;
      longitude = longitude ?? saved.longitude;
    }
  }
  const [row] = await db
    .insert(locationAliasesTable)
    .values({
      userId,
      alias: input.alias,
      aliasNormalized: normalizeAlias(input.alias),
      savedLocationId: input.savedLocationId ?? null,
      address: address ?? null,
      latitude: latitude ?? null,
      longitude: longitude ?? null,
      source,
    })
    .returning();
  return row;
}

export async function updateAlias(
  userId: string,
  id: string,
  patch: Partial<AliasInput>,
) {
  const [row] = await db
    .update(locationAliasesTable)
    .set({
      ...(patch.alias !== undefined
        ? { alias: patch.alias, aliasNormalized: normalizeAlias(patch.alias) }
        : {}),
      ...(patch.savedLocationId !== undefined ? { savedLocationId: patch.savedLocationId } : {}),
      ...(patch.address !== undefined ? { address: patch.address } : {}),
      ...(patch.latitude !== undefined ? { latitude: patch.latitude } : {}),
      ...(patch.longitude !== undefined ? { longitude: patch.longitude } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(locationAliasesTable.id, id),
        eq(locationAliasesTable.userId, userId),
        isNull(locationAliasesTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function deleteAlias(userId: string, id: string) {
  const [row] = await db
    .update(locationAliasesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(locationAliasesTable.id, id),
        eq(locationAliasesTable.userId, userId),
        isNull(locationAliasesTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}
