import { claimDueNow } from "./notificationSchedulerService";
import { recordSyncEvent } from "../sync/syncEventService";
import { logger } from "../../lib/logger";

const TICK_MS = 60_000;
let timer: NodeJS.Timeout | null = null;
let inFlight = false;

async function tick() {
  if (inFlight) return; // re-entrancy guard if a tick takes longer than TICK_MS
  inFlight = true;
  try {
    const claimed = await claimDueNow();
    if (claimed.length === 0) return;
    for (const n of claimed) {
      await recordSyncEvent({
        userId: n.userId,
        objectType: "notification",
        objectId: n.id,
        operation: "deliver",
        payload: {
          category: n.category,
          title: n.title,
          deepLink: n.deepLink ?? undefined,
          linkedObjectType: n.linkedObjectType ?? undefined,
          linkedObjectId: n.linkedObjectId ?? undefined,
        },
        source: "system",
      }).catch(() => undefined);
    }
    logger.info({ delivered: claimed.length }, "notifications.delivered");
  } catch (err) {
    logger.error({ err }, "notification delivery tick failed");
  } finally {
    inFlight = false;
  }
}

export function startNotificationDeliveryWorker() {
  if (timer) return;
  // Run once shortly after boot, then every TICK_MS.
  setTimeout(() => void tick(), 5_000);
  timer = setInterval(() => void tick(), TICK_MS);
  if (typeof timer.unref === "function") timer.unref();
  logger.info({ tickMs: TICK_MS }, "notification delivery worker started");
}

export function stopNotificationDeliveryWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
