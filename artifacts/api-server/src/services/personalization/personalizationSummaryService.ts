import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  db,
  userPreferencesTable,
  doordashFavoriteMerchantsTable,
  doordashReorderTemplatesTable,
  doordashDeliveryAddressesTable,
  doordashStorePreferencesTable,
  savedLocationsTable,
  locationAliasesTable,
  navigationPreferencesTable,
  mealPreferencesTable,
  groceryItemsTable,
  familyMembersTable,
  kidProfilesTable,
} from "@workspace/db";
import { listLearned, type LearnedPreference } from "./learnedPreferenceService";
import {
  PANTRY_STAPLE_CATEGORY,
  PANTRY_STAPLE_QTY_CATEGORY,
} from "./pantryStaplesService";

export interface PersonalizationItem {
  id: string;
  category: string;
  label: string;
  value: unknown;
  source: string;
  origin: "doordash" | "navigation" | "meals" | "grocery" | "family" | "learned";
  editable: boolean;
  deleteEndpoint: string | null;
  metadata?: Record<string, unknown>;
}

export interface PersonalizationSummary {
  generatedAt: string;
  totals: { sections: number; items: number };
  doordash: PersonalizationItem[];
  navigation: PersonalizationItem[];
  meals: PersonalizationItem[];
  grocery: PersonalizationItem[];
  family: PersonalizationItem[];
  learned: PersonalizationItem[];
}

const SECTION_LIMIT = 50;

async function loadDoordash(userId: string): Promise<PersonalizationItem[]> {
  const out: PersonalizationItem[] = [];

  const favs = await db
    .select()
    .from(doordashFavoriteMerchantsTable)
    .where(
      and(
        eq(doordashFavoriteMerchantsTable.userId, userId),
        isNull(doordashFavoriteMerchantsTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashFavoriteMerchantsTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const f of favs) {
    out.push({
      id: f.id,
      category: "favorite_merchant",
      label: f.name,
      value: { vertical: f.vertical, rank: f.rank },
      source: f.source,
      origin: "doordash",
      editable: false,
      deleteEndpoint: `/doordash/favorites/${f.id}`,
      metadata: { rank: f.rank },
    });
  }

  const tpls = await db
    .select()
    .from(doordashReorderTemplatesTable)
    .where(
      and(
        eq(doordashReorderTemplatesTable.userId, userId),
        isNull(doordashReorderTemplatesTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashReorderTemplatesTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const t of tpls) {
    out.push({
      id: t.id,
      category: "reorder_template",
      label: t.name,
      value: t.snapshot,
      source: t.source,
      origin: "doordash",
      editable: true,
      deleteEndpoint: `/doordash/templates/${t.id}`,
      metadata: { lastUsedAt: t.lastUsedAt },
    });
  }

  const addrs = await db
    .select()
    .from(doordashDeliveryAddressesTable)
    .where(
      and(
        eq(doordashDeliveryAddressesTable.userId, userId),
        isNull(doordashDeliveryAddressesTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashDeliveryAddressesTable.isDefault), desc(doordashDeliveryAddressesTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const a of addrs) {
    out.push({
      id: a.id,
      category: "delivery_address",
      label: a.label ?? a.line1 ?? "Address",
      value: {
        line1: a.line1,
        line2: a.line2,
        city: a.city,
        region: a.region,
        postalCode: a.postalCode,
        country: a.country,
        isDefault: a.isDefault === 1,
      },
      source: a.source,
      origin: "doordash",
      editable: true,
      deleteEndpoint: `/doordash/addresses/${a.id}`,
      metadata: { isDefault: a.isDefault === 1 },
    });
  }

  const stores = await db
    .select()
    .from(doordashStorePreferencesTable)
    .where(
      and(
        eq(doordashStorePreferencesTable.userId, userId),
        isNull(doordashStorePreferencesTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashStorePreferencesTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const s of stores) {
    out.push({
      id: s.id,
      category: "preferred_store",
      label: s.storeName ?? s.storeId,
      value: { storeId: s.storeId, category: s.category, rank: s.rank },
      source: s.source,
      origin: "doordash",
      editable: true,
      deleteEndpoint: `/doordash/store-preferences/${s.id}`,
    });
  }

  return out;
}

async function loadNavigation(userId: string): Promise<PersonalizationItem[]> {
  const out: PersonalizationItem[] = [];

  const locs = await db
    .select()
    .from(savedLocationsTable)
    .where(and(eq(savedLocationsTable.userId, userId), isNull(savedLocationsTable.deletedAt)))
    .orderBy(desc(savedLocationsTable.isFavorite), desc(savedLocationsTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const l of locs) {
    out.push({
      id: l.id,
      category: "saved_location",
      label: l.label,
      value: { address: l.address, latitude: l.latitude, longitude: l.longitude, isFavorite: l.isFavorite === 1 },
      source: l.source,
      origin: "navigation",
      editable: true,
      deleteEndpoint: `/navigation/saved-locations/${l.id}`,
      metadata: { isFavorite: l.isFavorite === 1, category: l.category },
    });
  }

  const aliases = await db
    .select()
    .from(locationAliasesTable)
    .where(and(eq(locationAliasesTable.userId, userId), isNull(locationAliasesTable.deletedAt)))
    .orderBy(desc(locationAliasesTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const a of aliases) {
    out.push({
      id: a.id,
      category: "location_alias",
      label: a.alias,
      value: { savedLocationId: a.savedLocationId },
      source: a.source,
      origin: "navigation",
      editable: true,
      deleteEndpoint: `/navigation/aliases/${a.id}`,
    });
  }

  const [pref] = await db
    .select()
    .from(navigationPreferencesTable)
    .where(eq(navigationPreferencesTable.userId, userId))
    .limit(1);
  if (pref) {
    out.push({
      id: pref.id,
      category: "navigation_preference",
      label: "Preferred navigation app",
      value: {
        preferredProvider: pref.preferredProvider,
        fallbackProvider: pref.fallbackProvider,
        travelMode: pref.travelMode,
      },
      source: pref.source,
      origin: "navigation",
      editable: true,
      deleteEndpoint: null,
    });
  }

  return out;
}

async function loadMeals(userId: string): Promise<PersonalizationItem[]> {
  const out: PersonalizationItem[] = [];

  const prefs = await db
    .select()
    .from(mealPreferencesTable)
    .where(and(eq(mealPreferencesTable.userId, userId), isNull(mealPreferencesTable.deletedAt)))
    .orderBy(desc(mealPreferencesTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const p of prefs) {
    out.push({
      id: p.id,
      category: "meal_preference",
      label: p.label,
      value: { value: p.value, severity: p.severity, familyMemberId: p.familyMemberId },
      source: p.source,
      origin: "meals",
      editable: true,
      deleteEndpoint: `/meals/preferences/${p.id}`,
    });
  }

  return out;
}

async function loadGrocery(userId: string): Promise<PersonalizationItem[]> {
  const out: PersonalizationItem[] = [];

  const items = await db
    .select()
    .from(groceryItemsTable)
    .where(
      and(
        eq(groceryItemsTable.userId, userId),
        eq(groceryItemsTable.isFavorite, 1),
        isNull(groceryItemsTable.deletedAt),
      ),
    )
    .orderBy(desc(groceryItemsTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const i of items) {
    out.push({
      id: i.id,
      category: "favorite_grocery_item",
      label: i.name,
      value: { unit: i.unit, categoryId: i.categoryId },
      source: i.source,
      origin: "grocery",
      editable: false,
      deleteEndpoint: `/grocery/items/${i.id}`,
    });
  }

  return out;
}

async function loadFamily(userId: string): Promise<PersonalizationItem[]> {
  const out: PersonalizationItem[] = [];

  const members = await db
    .select()
    .from(familyMembersTable)
    .where(and(eq(familyMembersTable.userId, userId), isNull(familyMembersTable.deletedAt)))
    .orderBy(desc(familyMembersTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const m of members) {
    out.push({
      id: m.id,
      category: "family_member",
      label: m.name,
      value: { relationship: m.relationship },
      source: m.source,
      origin: "family",
      editable: true,
      deleteEndpoint: `/family/members/${m.id}`,
    });
  }

  const kids = await db
    .select()
    .from(kidProfilesTable)
    .where(and(eq(kidProfilesTable.userId, userId), isNull(kidProfilesTable.deletedAt)))
    .orderBy(desc(kidProfilesTable.updatedAt))
    .limit(SECTION_LIMIT);
  for (const k of kids) {
    out.push({
      id: k.id,
      category: "kid_profile",
      label: k.name,
      value: { school: k.school, grade: k.grade, birthdate: k.birthdate },
      source: k.source,
      origin: "family",
      editable: true,
      deleteEndpoint: `/family/kids/${k.id}`,
    });
  }

  return out;
}

async function loadLearned(userId: string): Promise<PersonalizationItem[]> {
  const learned: LearnedPreference[] = await listLearned(userId);

  // Build a map of remembered (quantity, unit) per pantry-staple key so we can
  // surface them inline on the matching `pantry_staple` row instead of as a
  // separate, opaque `pantry_staple_qty` entry.
  const qtyByKey = new Map<string, { id: string; quantity: number; unit: string | null }>();
  for (const l of learned) {
    if (l.category !== PANTRY_STAPLE_QTY_CATEGORY) continue;
    const v = l.value.value as { quantity?: unknown; unit?: unknown } | null | undefined;
    const qty =
      v && typeof v === "object" && typeof v.quantity === "number" && Number.isFinite(v.quantity) && v.quantity > 0
        ? v.quantity
        : null;
    if (qty == null) continue;
    const unit =
      v && typeof v === "object" && typeof v.unit === "string" && v.unit.trim().length > 0 ? v.unit : null;
    qtyByKey.set(l.key, { id: l.id, quantity: qty, unit });
  }

  return learned
    .filter((l) => l.category !== PANTRY_STAPLE_QTY_CATEGORY)
    .map((l) => {
      const isStaple = l.category === PANTRY_STAPLE_CATEGORY;
      const remembered = isStaple ? qtyByKey.get(l.key) ?? null : null;
      return {
        id: l.id,
        category: l.category,
        label: l.value.label ?? `${l.category}:${l.key}`,
        value: l.value.value,
        source: l.value.source,
        origin: "learned" as const,
        editable: true,
        deleteEndpoint: `/preferences/learned/${l.id}`,
        metadata: {
          key: l.key,
          confidence: l.value.confidence,
          occurrences: l.value.occurrences,
          firstSeenAt: l.value.firstSeenAt,
          lastSeenAt: l.value.lastSeenAt,
          ...(remembered
            ? {
                lastQuantity: remembered.quantity,
                lastUnit: remembered.unit,
                quantityMemoryId: remembered.id,
              }
            : {}),
        },
      };
    });
}

export async function buildPersonalizationSummary(userId: string): Promise<PersonalizationSummary> {
  const [doordash, navigation, meals, grocery, family, learned] = await Promise.all([
    loadDoordash(userId).catch(() => []),
    loadNavigation(userId).catch(() => []),
    loadMeals(userId).catch(() => []),
    loadGrocery(userId).catch(() => []),
    loadFamily(userId).catch(() => []),
    loadLearned(userId).catch(() => []),
  ]);

  const items =
    doordash.length + navigation.length + meals.length + grocery.length + family.length + learned.length;

  return {
    generatedAt: new Date().toISOString(),
    totals: { sections: 6, items },
    doordash,
    navigation,
    meals,
    grocery,
    family,
    learned,
  };
}

// Silence unused-import warning when a table is reserved for future expansion.
void sql;
