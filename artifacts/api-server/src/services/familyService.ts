import { db, familyMembersTable } from "@workspace/db";
import type { FamilyMember, Source } from "@workspace/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { recordSyncEventSilent } from "./sync/syncEventService";

export interface CreateFamilyMemberInput {
  name: string;
  relationship?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface UpdateFamilyMemberInput {
  name?: string;
  relationship?: string | null;
  email?: string | null;
  phone?: string | null;
}

export async function listFamilyMembers(userId: string): Promise<FamilyMember[]> {
  return db
    .select()
    .from(familyMembersTable)
    .where(and(eq(familyMembersTable.userId, userId), isNull(familyMembersTable.deletedAt)))
    .orderBy(asc(familyMembersTable.name));
}

export async function createFamilyMember(
  userId: string,
  input: CreateFamilyMemberInput,
  source: Source = "web",
): Promise<FamilyMember> {
  const [row] = await db
    .insert(familyMembersTable)
    .values({
      userId,
      name: input.name,
      relationship: input.relationship ?? null,
      email: input.email ? input.email.toLowerCase() : null,
      phone: input.phone ?? null,
      source,
    })
    .returning();
  if (row) {
    recordSyncEventSilent({
      userId,
      objectType: "family_member",
      objectId: row.id,
      operation: "create",
      payload: { name: row.name, relationship: row.relationship },
      source,
    });
  }
  return row!;
}

export async function updateFamilyMember(
  userId: string,
  id: string,
  input: UpdateFamilyMemberInput,
  source: Source = "web",
): Promise<FamilyMember | null> {
  const update: Partial<typeof familyMembersTable.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) update.name = input.name;
  if ("relationship" in input) update.relationship = input.relationship ?? null;
  if ("email" in input) update.email = input.email ? input.email.toLowerCase() : null;
  if ("phone" in input) update.phone = input.phone ?? null;

  const [row] = await db
    .update(familyMembersTable)
    .set(update)
    .where(
      and(
        eq(familyMembersTable.id, id),
        eq(familyMembersTable.userId, userId),
        isNull(familyMembersTable.deletedAt),
      ),
    )
    .returning();
  if (!row) return null;
  recordSyncEventSilent({
    userId,
    objectType: "family_member",
    objectId: row.id,
    operation: "update",
    payload: { name: row.name },
    source,
  });
  return row;
}

export async function deleteFamilyMember(
  userId: string,
  id: string,
  source: Source = "web",
): Promise<boolean> {
  const [row] = await db
    .update(familyMembersTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(familyMembersTable.id, id),
        eq(familyMembersTable.userId, userId),
        isNull(familyMembersTable.deletedAt),
      ),
    )
    .returning({ id: familyMembersTable.id });
  if (!row) return false;
  recordSyncEventSilent({
    userId,
    objectType: "family_member",
    objectId: id,
    operation: "delete",
    source,
  });
  return true;
}
