import { claimDueNow } from "./notificationSchedulerService";
import { recordSyncEvent, cleanupOldSyncEvents } from "../sync/syncEventService";
import { cleanupExpiredPredictions } from "../predictive/predictiveAssistantService";
import { sweepOrphanedFridgeScanObjects } from "../pantry/fridgeScanService";
import { logger } from "../../lib/logger";

const TICK_MS = 60_000;
const CLEANUP_EVERY_TICKS = 10; // every ~10 minutes
const FRIDGE_SWEEP_EVERY_TICKS = 60 * 24; // ~once per day
let timer: NodeJS.Timeout | null = null;
let inFlight = false;
let tickCount = 0;

async function tick() {
  if (inFlight) return; // re-entrancy guard if a tick takes longer than TICK_MS
  inFlight = true;
  try {
    tickCount++;
    if (tickCount % CLEANUP_EVERY_TICKS === 0) {
      try {
        const removed = await cleanupExpiredPredictions();
        if (removed > 0) logger.info({ removed }, "predictions.cleaned");
      } catch (err) {
        logger.warn({ err }, "predictions cleanup failed");
      }
      // Fire-and-forget — sync_events can grow unbounded with PII payloads.
      void cleanupOldSyncEvents()
        .then(({ deleted }) => {
          if (deleted > 0) logger.info({ deleted }, "sync_events.cleaned");
        })
        .catch((err) => {
          logger.warn({ err }, "sync_events cleanup failed");
        });
    }
    if (tickCount % FRIDGE_SWEEP_EVERY_TICKS === 0) {
      void sweepOrphanedFridgeScanObjects()
        .then(({ scanned, deleted }) => {
          if (deleted > 0)
            logger.info({ scanned, deleted }, "fridge_scans.orphans.cleaned");
        })
        .catch((err) => {
          logger.warn({ err }, "fridge_scans orphan sweep failed");
        });
    }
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
  // Kick the orphan sweep once on boot so frequent restarts don't starve the
  // daily cadence (which relies on in-memory tickCount).
  setTimeout(() => {
    void sweepOrphanedFridgeScanObjects()
      .then(({ scanned, deleted }) => {
        if (deleted > 0)
          logger.info({ scanned, deleted }, "fridge_scans.orphans.cleaned");
      })
      .catch((err) => {
        logger.warn({ err }, "fridge_scans orphan sweep failed (boot)");
      });
  }, 30_000);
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
