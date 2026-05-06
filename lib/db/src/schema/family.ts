import {
  date,
  index,
  pgTable,
  text,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const familyMembersTable = pgTable(
  "family_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    relationship: varchar("relationship", { length: 32 }),
    email: varchar("email", { length: 320 }),
    phone: varchar("phone", { length: 32 }),
    linkedUserId: uuid("linked_user_id").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("family_members_user_idx").on(t.userId),
    index("family_members_linked_idx").on(t.linkedUserId),
    index("family_members_updated_idx").on(t.updatedAt),
    index("family_members_sync_idx").on(t.syncVersion),
    index("family_members_deleted_idx").on(t.deletedAt),
    index("family_members_status_idx").on(t.status),
    index("family_members_source_idx").on(t.source),
  ],
);

export const kidProfilesTable = pgTable(
  "kid_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    familyMemberId: uuid("family_member_id").references(() => familyMembersTable.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    birthdate: date("birthdate"),
    school: text("school"),
    grade: varchar("grade", { length: 16 }),
    notes: text("notes"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("kid_profiles_user_idx").on(t.userId),
    index("kid_profiles_family_idx").on(t.familyMemberId),
    index("kid_profiles_updated_idx").on(t.updatedAt),
    index("kid_profiles_sync_idx").on(t.syncVersion),
    index("kid_profiles_deleted_idx").on(t.deletedAt),
    index("kid_profiles_status_idx").on(t.status),
    index("kid_profiles_source_idx").on(t.source),
  ],
);

export const insertFamilyMemberSchema = createInsertSchema(familyMembersTable);
export const selectFamilyMemberSchema = createSelectSchema(familyMembersTable);
export type FamilyMember = typeof familyMembersTable.$inferSelect;
export type InsertFamilyMember = typeof familyMembersTable.$inferInsert;

export const insertKidProfileSchema = createInsertSchema(kidProfilesTable);
export const selectKidProfileSchema = createSelectSchema(kidProfilesTable);
export type KidProfile = typeof kidProfilesTable.$inferSelect;
export type InsertKidProfile = typeof kidProfilesTable.$inferInsert;
