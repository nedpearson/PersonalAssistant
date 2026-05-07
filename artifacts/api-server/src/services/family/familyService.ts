import {
  db,
  familyMembersTable,
  kidProfilesTable,
  type FamilyMember,
  type KidProfile,
} from "@workspace/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { recordSyncEventSilent } from "../sync/syncEventService";

export interface CreateFamilyMemberInput {
  name: string;
  relationship?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedUserId?: string | null;
}

export interface UpdateFamilyMemberInput {
  name?: string;
  relationship?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedUserId?: string | null;
}

export async function listFamilyMembers(userId: string): Promise<FamilyMember[]> {
  return db
    .select()
    .from(familyMembersTable)
    .where(and(eq(familyMembersTable.userId, userId), isNull(familyMembersTable.deletedAt)))
    .orderBy(asc(familyMembersTable.name));
}

export async function getFamilyMember(userId: string, id: string): Promise<FamilyMember | null> {
  const [row] = await db
    .select()
    .from(familyMembersTable)
    .where(
      and(
        eq(familyMembersTable.id, id),
        eq(familyMembersTable.userId, userId),
        isNull(familyMembersTable.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function createFamilyMember(
  userId: string,
  input: CreateFamilyMemberInput,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<FamilyMember> {
  const [row] = await db
    .insert(familyMembersTable)
    .values({
      userId,
      name: input.name,
      relationship: input.relationship ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      linkedUserId: input.linkedUserId ?? null,
      source,
    })
    .returning();
  if (!row) throw new Error("failed to insert family_member");
  void recordSyncEventSilent({
    userId,
    objectType: "family_member",
    objectId: row.id,
    operation: "create",
    source,
  });
  return row;
}

export async function updateFamilyMember(
  userId: string,
  id: string,
  input: UpdateFamilyMemberInput,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<FamilyMember | null> {
  const [row] = await db
    .update(familyMembersTable)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.relationship !== undefined ? { relationship: input.relationship } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.linkedUserId !== undefined ? { linkedUserId: input.linkedUserId } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(familyMembersTable.id, id),
        eq(familyMembersTable.userId, userId),
        isNull(familyMembersTable.deletedAt),
      ),
    )
    .returning();
  if (!row) return null;
  void recordSyncEventSilent({
    userId,
    objectType: "family_member",
    objectId: row.id,
    operation: "update",
    source,
  });
  return row;
}

export async function deleteFamilyMember(
  userId: string,
  id: string,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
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
  void recordSyncEventSilent({
    userId,
    objectType: "family_member",
    objectId: row.id,
    operation: "delete",
    source,
  });
  return true;
}

export interface CreateKidProfileInput {
  name: string;
  familyMemberId?: string | null;
  birthdate?: string | null;
  school?: string | null;
  grade?: string | null;
  notes?: string | null;
}

export interface UpdateKidProfileInput {
  name?: string;
  familyMemberId?: string | null;
  birthdate?: string | null;
  school?: string | null;
  grade?: string | null;
  notes?: string | null;
}

export async function listKidProfiles(userId: string): Promise<KidProfile[]> {
  return db
    .select()
    .from(kidProfilesTable)
    .where(and(eq(kidProfilesTable.userId, userId), isNull(kidProfilesTable.deletedAt)))
    .orderBy(asc(kidProfilesTable.name));
}

export async function createKidProfile(
  userId: string,
  input: CreateKidProfileInput,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<KidProfile> {
  const [row] = await db
    .insert(kidProfilesTable)
    .values({
      userId,
      name: input.name,
      familyMemberId: input.familyMemberId ?? null,
      birthdate: input.birthdate ?? null,
      school: input.school ?? null,
      grade: input.grade ?? null,
      notes: input.notes ?? null,
      source,
    })
    .returning();
  if (!row) throw new Error("failed to insert kid_profile");
  void recordSyncEventSilent({
    userId,
    objectType: "kid_profile",
    objectId: row.id,
    operation: "create",
    source,
  });
  return row;
}

export async function updateKidProfile(
  userId: string,
  id: string,
  input: UpdateKidProfileInput,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<KidProfile | null> {
  const [row] = await db
    .update(kidProfilesTable)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.familyMemberId !== undefined ? { familyMemberId: input.familyMemberId } : {}),
      ...(input.birthdate !== undefined ? { birthdate: input.birthdate } : {}),
      ...(input.school !== undefined ? { school: input.school } : {}),
      ...(input.grade !== undefined ? { grade: input.grade } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(kidProfilesTable.id, id),
        eq(kidProfilesTable.userId, userId),
        isNull(kidProfilesTable.deletedAt),
      ),
    )
    .returning();
  if (!row) return null;
  void recordSyncEventSilent({
    userId,
    objectType: "kid_profile",
    objectId: row.id,
    operation: "update",
    source,
  });
  return row;
}

export async function deleteKidProfile(
  userId: string,
  id: string,
  source: "web" | "mobile" | "siri" | "ai" | "system" = "web",
): Promise<boolean> {
  const [row] = await db
    .update(kidProfilesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(kidProfilesTable.id, id),
        eq(kidProfilesTable.userId, userId),
        isNull(kidProfilesTable.deletedAt),
      ),
    )
    .returning({ id: kidProfilesTable.id });
  if (!row) return false;
  void recordSyncEventSilent({
    userId,
    objectType: "kid_profile",
    objectId: row.id,
    operation: "delete",
    source,
  });
  return true;
}
