/**
 * Resolve a navigation destination from one of several sources:
 *   - alias (e.g. "school", "Jack's practice")
 *   - saved location id
 *   - next calendar event with a location (optionally title-filtered)
 *   - latest DoorDash draft pickup address
 *   - free-form address (passes through)
 *
 * Returns a normalized {address, lat?, lng?, label?, resolvedFrom, sourceObjectType?, sourceObjectId?}
 * tuple suitable for handing to navigationService.
 */
import { db } from "@workspace/db";
import {
  calendarEventsTable,
  calendarsTable,
  doordashOrderDraftsTable,
  doordashDeliveryAddressesTable,
} from "@workspace/db/schema";
import { and, asc, desc, eq, gte, isNotNull, isNull, ne, or } from "drizzle-orm";
import {
  findAliasByName,
} from "./locationAliasService";
import { getSavedLocation } from "./savedLocationService";

export type ResolvedSource =
  | "alias"
  | "saved"
  | "address"
  | "next_event"
  | "family_pickup"
  | "doordash_pickup";

export interface ResolvedDestination {
  address: string;
  latitude: number | null;
  longitude: number | null;
  label: string | null;
  resolvedFrom: ResolvedSource;
  sourceObjectType: string | null;
  sourceObjectId: string | null;
}

export interface ResolveInput {
  /** Free-form address — used directly if provided. */
  address?: string | null;
  /** Saved-location id. */
  savedLocationId?: string | null;
  /** Alias name (case-insensitive). */
  alias?: string | null;
  /** Resolve to user's next calendar event with a location. */
  useNextEvent?: boolean;
  /** Optional substring filter on event title (used with useNextEvent or family pickup). */
  filterTitle?: string | null;
  /** Resolve to next family-flagged event with a location. */
  useFamilyPickup?: boolean;
  /** Resolve to latest DoorDash draft pickup address. */
  useDoordashPickup?: boolean;
}

export async function resolveDestination(
  userId: string,
  input: ResolveInput,
): Promise<ResolvedDestination | null> {
  // 1) Alias takes precedence over free text.
  if (input.alias) {
    const alias = await findAliasByName(userId, input.alias);
    if (alias) {
      return {
        address: alias.address ?? "",
        latitude: alias.latitude,
        longitude: alias.longitude,
        label: alias.alias,
        resolvedFrom: "alias",
        sourceObjectType: "location_alias",
        sourceObjectId: alias.id,
      };
    }
  }

  // 2) Saved location by id.
  if (input.savedLocationId) {
    const saved = await getSavedLocation(userId, input.savedLocationId);
    if (saved) {
      return {
        address: saved.address,
        latitude: saved.latitude,
        longitude: saved.longitude,
        label: saved.label,
        resolvedFrom: "saved",
        sourceObjectType: "saved_location",
        sourceObjectId: saved.id,
      };
    }
  }

  // 3) Next calendar event / family pickup.
  // family_pickup additionally restricts to family-flagged events:
  // either the event has a familyMemberId OR the parent calendar.kind = "family"|"shared".
  if (input.useNextEvent || input.useFamilyPickup) {
    const baseWhere = and(
      eq(calendarEventsTable.userId, userId),
      gte(calendarEventsTable.startsAt, new Date()),
      isNotNull(calendarEventsTable.location),
      ne(calendarEventsTable.location, ""),
      isNull(calendarEventsTable.deletedAt),
    );
    let rows: Array<typeof calendarEventsTable.$inferSelect>;
    if (input.useFamilyPickup) {
      const joined = await db
        .select({ event: calendarEventsTable })
        .from(calendarEventsTable)
        .leftJoin(calendarsTable, eq(calendarEventsTable.calendarId, calendarsTable.id))
        .where(
          and(
            baseWhere,
            or(
              isNotNull(calendarEventsTable.familyMemberId),
              eq(calendarsTable.kind, "family"),
              eq(calendarsTable.kind, "shared"),
            ),
          ),
        )
        .orderBy(asc(calendarEventsTable.startsAt))
        .limit(20);
      rows = joined.map((r) => r.event);
    } else {
      rows = await db
        .select()
        .from(calendarEventsTable)
        .where(baseWhere)
        .orderBy(asc(calendarEventsTable.startsAt))
        .limit(20);
    }
    const filter = input.filterTitle?.toLowerCase().trim();
    const match = filter
      ? rows.find((r) => r.title.toLowerCase().includes(filter))
      : rows[0];
    if (match && match.location) {
      return {
        address: match.location,
        latitude: null,
        longitude: null,
        label: match.title,
        resolvedFrom: input.useFamilyPickup ? "family_pickup" : "next_event",
        sourceObjectType: "calendar_event",
        sourceObjectId: match.id,
      };
    }
  }

  // 4) DoorDash pickup → latest draft's delivery address.
  if (input.useDoordashPickup) {
    const [draft] = await db
      .select()
      .from(doordashOrderDraftsTable)
      .where(
        and(
          eq(doordashOrderDraftsTable.userId, userId),
          isNull(doordashOrderDraftsTable.deletedAt),
        ),
      )
      .orderBy(desc(doordashOrderDraftsTable.createdAt))
      .limit(1);
    if (draft?.deliveryAddressId) {
      const [addr] = await db
        .select()
        .from(doordashDeliveryAddressesTable)
        .where(
          and(
            eq(doordashDeliveryAddressesTable.id, draft.deliveryAddressId),
            eq(doordashDeliveryAddressesTable.userId, userId),
            isNull(doordashDeliveryAddressesTable.deletedAt),
          ),
        )
        .limit(1);
      if (addr) {
        const tail = [addr.city, addr.region, addr.postalCode]
          .filter(Boolean)
          .join(" ");
        const oneLine = [addr.line1, addr.line2, tail]
          .filter((s) => s && String(s).trim())
          .join(", ");
        return {
          address: oneLine,
          latitude: addr.latitude,
          longitude: addr.longitude,
          label: addr.label ?? draft.storeName ?? "DoorDash pickup",
          resolvedFrom: "doordash_pickup",
          sourceObjectType: "doordash_draft",
          sourceObjectId: draft.id,
        };
      }
    }
  }

  // 5) Free-form address fallthrough.
  if (input.address && input.address.trim()) {
    return {
      address: input.address.trim(),
      latitude: null,
      longitude: null,
      label: null,
      resolvedFrom: "address",
      sourceObjectType: null,
      sourceObjectId: null,
    };
  }

  return null;
}
