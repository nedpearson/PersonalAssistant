/**
 * Build navigation deep links for an event location.
 *
 * - Waze: https://waze.com/ul?q=...&navigate=yes (universal link → app or web)
 * - Google Maps: https://www.google.com/maps/dir/?api=1&destination=...
 *
 * Both hosts are explicitly allowlisted; we sanitize through `new URL` so
 * caller-supplied strings can never produce a non-http(s) target.
 */
import { buildWazeLink } from "../voice/wazeService";

const MAPS_HOST_ALLOWLIST = new Set([
  "google.com",
  "www.google.com",
  "maps.google.com",
]);

export function buildGoogleMapsLink(opts: {
  address?: string | null;
  lat?: number;
  lng?: number;
}): string | null {
  const params = new URLSearchParams();
  params.set("api", "1");
  if (typeof opts.lat === "number" && typeof opts.lng === "number") {
    params.set("destination", `${opts.lat},${opts.lng}`);
  } else if (opts.address && opts.address.trim()) {
    params.set("destination", opts.address.trim());
  } else {
    return null;
  }
  const url = `https://www.google.com/maps/dir/?${params.toString()}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!MAPS_HOST_ALLOWLIST.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface EventNavigation {
  waze: string | null;
  googleMaps: string | null;
}

export function getEventNavigation(event: {
  location?: string | null;
}): EventNavigation {
  const address = event.location?.trim();
  if (!address) return { waze: null, googleMaps: null };
  return {
    waze: buildWazeLink({ address }),
    googleMaps: buildGoogleMapsLink({ address }),
  };
}
