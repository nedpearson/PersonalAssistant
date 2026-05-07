/**
 * Google Maps directions URL builder. Allowlisted to google.com hosts.
 * https://www.google.com/maps/dir/?api=1&destination=<addr|lat,lng>&travelmode=driving
 */
const MAPS_HOST_ALLOWLIST = new Set([
  "google.com",
  "www.google.com",
  "maps.google.com",
]);

export type TravelMode = "driving" | "walking" | "bicycling" | "transit";

export interface GoogleMapsLinkOpts {
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  travelMode?: TravelMode;
}

export function buildGoogleMapsDeepLink(opts: GoogleMapsLinkOpts): string | null {
  const params = new URLSearchParams();
  params.set("api", "1");
  if (typeof opts.lat === "number" && typeof opts.lng === "number") {
    params.set("destination", `${opts.lat},${opts.lng}`);
  } else if (opts.address && opts.address.trim()) {
    params.set("destination", opts.address.trim());
  } else {
    return null;
  }
  params.set("travelmode", opts.travelMode ?? "driving");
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
