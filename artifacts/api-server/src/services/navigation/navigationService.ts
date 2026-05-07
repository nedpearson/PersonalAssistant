/**
 * Navigation orchestrator: resolve a destination, build a deep link with the
 * user's preferred provider (with fallback), persist navigation_history +
 * route_handoff_logs, and return the link.
 */
import { db } from "@workspace/db";
import {
  navigationPreferencesTable,
  navigationHistoryTable,
  routeHandoffLogsTable,
} from "@workspace/db/schema";
import type { Source } from "@workspace/db";
import { and, desc, eq, isNull } from "drizzle-orm";
import { buildWazeDeepLink } from "./wazeDeepLinkService";
import { recordSyncEventSilent } from "../sync/syncEventService";
import {
  buildGoogleMapsDeepLink,
  type TravelMode,
} from "./googleMapsLinkService";
import {
  resolveDestination,
  type ResolveInput,
  type ResolvedDestination,
} from "./locationResolverService";

export type NavProvider = "waze" | "google_maps" | "apple_maps";

export interface NavigationPreferenceData {
  preferredProvider: NavProvider;
  fallbackProvider: NavProvider;
  travelMode: TravelMode;
}

const DEFAULT_PREF: NavigationPreferenceData = {
  preferredProvider: "waze",
  fallbackProvider: "google_maps",
  travelMode: "driving",
};

export async function getPreference(userId: string): Promise<NavigationPreferenceData> {
  const [row] = await db
    .select()
    .from(navigationPreferencesTable)
    .where(
      and(
        eq(navigationPreferencesTable.userId, userId),
        isNull(navigationPreferencesTable.deletedAt),
      ),
    )
    .limit(1);
  if (!row) return DEFAULT_PREF;
  return {
    preferredProvider: row.preferredProvider as NavProvider,
    fallbackProvider: row.fallbackProvider as NavProvider,
    travelMode: row.travelMode as TravelMode,
  };
}

export async function upsertPreference(
  userId: string,
  patch: Partial<NavigationPreferenceData>,
  source: Source = "web",
): Promise<NavigationPreferenceData> {
  const current = await getPreference(userId);
  const next = { ...current, ...patch };
  const [existing] = await db
    .select()
    .from(navigationPreferencesTable)
    .where(
      and(
        eq(navigationPreferencesTable.userId, userId),
        isNull(navigationPreferencesTable.deletedAt),
      ),
    )
    .limit(1);
  if (existing) {
    await db
      .update(navigationPreferencesTable)
      .set({
        preferredProvider: next.preferredProvider,
        fallbackProvider: next.fallbackProvider,
        travelMode: next.travelMode,
        updatedAt: new Date(),
      })
      .where(eq(navigationPreferencesTable.id, existing.id));
  } else {
    await db.insert(navigationPreferencesTable).values({
      userId,
      preferredProvider: next.preferredProvider,
      fallbackProvider: next.fallbackProvider,
      travelMode: next.travelMode,
      source,
    });
  }
  return next;
}

/** Apple Maps fallback emits a maps:// universal link via maps.apple.com. */
function buildAppleMapsLink(opts: {
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
}): string | null {
  // We deliberately only return https://maps.apple.com (not the maps:// scheme)
  // so it stays inside an https allowlist.
  const params = new URLSearchParams();
  if (typeof opts.lat === "number" && typeof opts.lng === "number") {
    params.set("ll", `${opts.lat},${opts.lng}`);
  } else if (opts.address?.trim()) {
    params.set("q", opts.address.trim());
  } else {
    return null;
  }
  params.set("dirflg", "d");
  const url = `https://maps.apple.com/?${params.toString()}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname.toLowerCase() !== "maps.apple.com") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function buildLink(
  provider: NavProvider,
  dest: ResolvedDestination,
  travelMode: TravelMode,
): string | null {
  switch (provider) {
    case "waze":
      return buildWazeDeepLink({
        address: dest.address,
        lat: dest.latitude,
        lng: dest.longitude,
        utmSource: "lifeflow_ai",
      });
    case "google_maps":
      return buildGoogleMapsDeepLink({
        address: dest.address,
        lat: dest.latitude,
        lng: dest.longitude,
        travelMode,
      });
    case "apple_maps":
      return buildAppleMapsLink({
        address: dest.address,
        lat: dest.latitude,
        lng: dest.longitude,
      });
    default:
      return null;
  }
}

export interface NavigateResult {
  status: "ok" | "no_destination" | "no_link";
  provider: NavProvider | null;
  deepLinkUrl: string | null;
  destination: ResolvedDestination | null;
  spokenReply: string;
}

export interface NavigateInput extends ResolveInput {
  providerOverride?: NavProvider | null;
}

export async function navigate(
  userId: string,
  input: NavigateInput,
  source: Source = "web",
): Promise<NavigateResult> {
  const dest = await resolveDestination(userId, input);
  if (!dest || !dest.address) {
    return {
      status: "no_destination",
      provider: null,
      deepLinkUrl: null,
      destination: null,
      spokenReply: "I couldn't find a destination to navigate to.",
    };
  }
  const pref = await getPreference(userId);
  const providers: NavProvider[] = [];
  if (input.providerOverride) providers.push(input.providerOverride);
  if (!providers.includes(pref.preferredProvider)) providers.push(pref.preferredProvider);
  if (!providers.includes(pref.fallbackProvider)) providers.push(pref.fallbackProvider);

  let chosen: NavProvider | null = null;
  let link: string | null = null;
  for (const p of providers) {
    const url = buildLink(p, dest, pref.travelMode);
    if (url) {
      chosen = p;
      link = url;
      break;
    }
  }

  if (!chosen || !link) {
    return {
      status: "no_link",
      provider: null,
      deepLinkUrl: null,
      destination: dest,
      spokenReply: "I couldn't build a navigation link for that destination.",
    };
  }

  // Persist history + handoff log (best-effort).
  const [historyRow] = await db.insert(navigationHistoryTable).values({
    userId,
    destinationLabel: dest.label,
    address: dest.address,
    latitude: dest.latitude,
    longitude: dest.longitude,
    provider: chosen,
    deepLinkUrl: link,
    resolvedFrom: dest.resolvedFrom,
    sourceObjectType: dest.sourceObjectType,
    sourceObjectId: dest.sourceObjectId,
    source,
  }).returning();
  if (historyRow) {
    recordSyncEventSilent({
      userId,
      objectType: "navigation",
      objectId: historyRow.id,
      operation: "create",
      payload: { provider: chosen, address: dest.address, label: dest.label ?? null },
      source,
    });
  }
  await db.insert(routeHandoffLogsTable).values({
    userId,
    provider: chosen,
    deepLinkUrl: link,
    succeeded: 1,
    source,
  });

  const niceProvider =
    chosen === "waze" ? "Waze" : chosen === "google_maps" ? "Google Maps" : "Apple Maps";
  const niceDest = dest.label ?? dest.address;
  return {
    status: "ok",
    provider: chosen,
    deepLinkUrl: link,
    destination: dest,
    spokenReply: `Opening ${niceProvider} to ${niceDest}.`,
  };
}

export async function listHistory(userId: string, limit = 50) {
  return db
    .select()
    .from(navigationHistoryTable)
    .where(
      and(
        eq(navigationHistoryTable.userId, userId),
        isNull(navigationHistoryTable.deletedAt),
      ),
    )
    .orderBy(desc(navigationHistoryTable.createdAt))
    .limit(limit);
}
