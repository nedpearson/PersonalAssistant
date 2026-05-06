import { db } from "@workspace/db";
import { doordashHandoffLogsTable } from "@workspace/db/schema";

const DOORDASH_HOST_ALLOWLIST = new Set(["www.doordash.com", "doordash.com"]);

/** Only allow https:// URLs whose hostname is on the DoorDash allowlist. */
function sanitizeDoorDashUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!DOORDASH_HOST_ALLOWLIST.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildDeepLink(storeId?: string | null, storeName?: string | null, storeUrl?: string | null): string {
  const safe = sanitizeDoorDashUrl(storeUrl);
  if (safe) return safe;
  if (storeId) return `https://www.doordash.com/store/${encodeURIComponent(storeId)}/`;
  if (storeName) return `https://www.doordash.com/search/store/?q=${encodeURIComponent(storeName)}`;
  return "https://www.doordash.com/";
}

export async function logHandoff(params: {
  userId: string;
  draftId: string;
  deepLinkUrl: string;
  source?: "siri" | "web" | "mobile";
}) {
  await db.insert(doordashHandoffLogsTable).values({
    userId: params.userId,
    draftId: params.draftId,
    handoffMode: "deep_link",
    deepLinkUrl: params.deepLinkUrl,
    succeeded: 1,
    source: params.source ?? "siri",
  });
}
