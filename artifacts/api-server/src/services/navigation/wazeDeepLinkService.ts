/**
 * Waze deep-link builder. Always emits https://waze.com/ul universal links so
 * they resolve to the Waze app when installed and to the website otherwise.
 * Adds optional utm_source for attribution.
 */
const WAZE_HOST_ALLOWLIST = new Set(["waze.com", "www.waze.com"]);

export interface WazeLinkOpts {
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  utmSource?: string;
}

export function buildWazeDeepLink(opts: WazeLinkOpts): string | null {
  const params = new URLSearchParams();
  if (typeof opts.lat === "number" && typeof opts.lng === "number") {
    params.set("ll", `${opts.lat},${opts.lng}`);
  } else if (opts.address && opts.address.trim()) {
    params.set("q", opts.address.trim());
  } else {
    return null;
  }
  params.set("navigate", "yes");
  if (opts.utmSource) params.set("utm_source", opts.utmSource);
  const url = `https://waze.com/ul?${params.toString()}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!WAZE_HOST_ALLOWLIST.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
