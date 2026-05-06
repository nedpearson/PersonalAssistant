import {
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const recipesTable = pgTable(
  "recipes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    instructions: text("instructions"),
    servings: integer("servings").notNull().default(1),
    prepMinutes: integer("prep_minutes"),
    cookMinutes: integer("cook_minutes"),
    category: varchar("category", { length: 64 }),
    sourceUrl: text("source_url"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("recipes_user_idx").on(t.userId),
    index("recipes_category_idx").on(t.category),
    index("recipes_updated_idx").on(t.updatedAt),
    index("recipes_sync_idx").on(t.syncVersion),
    index("recipes_deleted_idx").on(t.deletedAt),
    index("recipes_status_idx").on(t.status),
    index("recipes_source_idx").on(t.source),
  ],
);

export const recipeIngredientsTable = pgTable(
  "recipe_ingredients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipesTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    quantity: doublePrecision("quantity").notNull().default(1),
    unit: varchar("unit", { length: 32 }),
    notes: text("notes"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("recipe_ingredients_user_idx").on(t.userId),
    index("recipe_ingredients_recipe_idx").on(t.recipeId),
    index("recipe_ingredients_updated_idx").on(t.updatedAt),
    index("recipe_ingredients_sync_idx").on(t.syncVersion),
    index("recipe_ingredients_deleted_idx").on(t.deletedAt),
    index("recipe_ingredients_status_idx").on(t.status),
    index("recipe_ingredients_source_idx").on(t.source),
  ],
);

export const mealPlansTable = pgTable(
  "meal_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    weekStart: date("week_start").notNull(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("meal_plans_user_idx").on(t.userId),
    index("meal_plans_week_idx").on(t.weekStart),
    index("meal_plans_updated_idx").on(t.updatedAt),
    index("meal_plans_sync_idx").on(t.syncVersion),
    index("meal_plans_deleted_idx").on(t.deletedAt),
    index("meal_plans_status_idx").on(t.status),
    index("meal_plans_source_idx").on(t.source),
  ],
);

export const mealPlanEntriesTable = pgTable(
  "meal_plan_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    mealPlanId: uuid("meal_plan_id")
      .notNull()
      .references(() => mealPlansTable.id, { onDelete: "cascade" }),
    recipeId: uuid("recipe_id").references(() => recipesTable.id, {
      onDelete: "set null",
    }),
    scheduledDate: date("scheduled_date").notNull(),
    mealType: varchar("meal_type", { length: 16 }).notNull().default("dinner"),
    servings: integer("servings").notNull().default(1),
    notes: text("notes"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("meal_plan_entries_user_idx").on(t.userId),
    index("meal_plan_entries_plan_idx").on(t.mealPlanId),
    index("meal_plan_entries_recipe_idx").on(t.recipeId),
    index("meal_plan_entries_date_idx").on(t.scheduledDate),
    index("meal_plan_entries_updated_idx").on(t.updatedAt),
    index("meal_plan_entries_sync_idx").on(t.syncVersion),
    index("meal_plan_entries_deleted_idx").on(t.deletedAt),
    index("meal_plan_entries_status_idx").on(t.status),
    index("meal_plan_entries_source_idx").on(t.source),
  ],
);

export const mealPreferencesTable = pgTable(
  "meal_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    familyMemberId: uuid("family_member_id"),
    label: varchar("label", { length: 64 }).notNull(),
    value: text("value").notNull(),
    severity: varchar("severity", { length: 16 }).notNull().default("preference"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("meal_preferences_user_idx").on(t.userId),
    index("meal_preferences_family_idx").on(t.familyMemberId),
    index("meal_preferences_label_idx").on(t.label),
    index("meal_preferences_updated_idx").on(t.updatedAt),
    index("meal_preferences_sync_idx").on(t.syncVersion),
    index("meal_preferences_deleted_idx").on(t.deletedAt),
    index("meal_preferences_status_idx").on(t.status),
    index("meal_preferences_source_idx").on(t.source),
  ],
);

export const insertRecipeSchema = createInsertSchema(recipesTable);
export const selectRecipeSchema = createSelectSchema(recipesTable);
export type Recipe = typeof recipesTable.$inferSelect;
export type InsertRecipe = typeof recipesTable.$inferInsert;

export const insertRecipeIngredientSchema = createInsertSchema(recipeIngredientsTable);
export const selectRecipeIngredientSchema = createSelectSchema(recipeIngredientsTable);
export type RecipeIngredient = typeof recipeIngredientsTable.$inferSelect;
export type InsertRecipeIngredient = typeof recipeIngredientsTable.$inferInsert;

export const insertMealPlanSchema = createInsertSchema(mealPlansTable);
export const selectMealPlanSchema = createSelectSchema(mealPlansTable);
export type MealPlan = typeof mealPlansTable.$inferSelect;
export type InsertMealPlan = typeof mealPlansTable.$inferInsert;

export const insertMealPlanEntrySchema = createInsertSchema(mealPlanEntriesTable);
export const selectMealPlanEntrySchema = createSelectSchema(mealPlanEntriesTable);
export type MealPlanEntry = typeof mealPlanEntriesTable.$inferSelect;
export type InsertMealPlanEntry = typeof mealPlanEntriesTable.$inferInsert;

export const insertMealPreferenceSchema = createInsertSchema(mealPreferencesTable);
export const selectMealPreferenceSchema = createSelectSchema(mealPreferencesTable);
export type MealPreference = typeof mealPreferencesTable.$inferSelect;
export type InsertMealPreference = typeof mealPreferencesTable.$inferInsert;
