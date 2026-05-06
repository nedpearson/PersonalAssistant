import { NativeModules, Platform } from "react-native";

interface NativeBinding {
  nativeId: string;
  nativeKind: "alarmkit" | "notification";
}

interface AppleReminderResult {
  appleItemId: string;
  listName: string;
}

interface LifeFlowBridgeModule {
  setAuthContext(
    token: string | null,
    apiBase: string | null,
    deviceId: string | null,
    userId: string | null,
  ): Promise<void>;
  clearAuthContext(): Promise<void>;
  requestNotificationsAuthorization(): Promise<boolean>;
  requestRemindersAuthorization(): Promise<boolean>;
  scheduleLocalAlarm(
    triggerAtIso: string,
    label: string,
    snoozeMinutes: number,
  ): Promise<NativeBinding>;
  scheduleLocalTimer(
    durationSeconds: number,
    label: string | null,
  ): Promise<NativeBinding>;
  cancelLocalSchedule(nativeId: string, nativeKind: string): Promise<void>;
  addAppleReminder(
    title: string,
    notes: string | null,
    dueDateIso: string | null,
    listName: string | null,
  ): Promise<AppleReminderResult>;
}

const native: LifeFlowBridgeModule | undefined = NativeModules.LifeFlowBridge;
const isIOS = () => Platform.OS === "ios" && !!native;

/**
 * Push the signed-in user's auth context into shared App Group storage so
 * iOS Siri App Intents can call the LifeFlow API on the user's behalf.
 *
 * Safe to call on Android / web / Expo Go — it's a no-op when the native
 * module isn't present.
 */
export async function setSiriAuthContext(params: {
  token: string | null;
  apiBase: string | null;
  deviceId?: string | null;
  userId?: string | null;
}): Promise<void> {
  if (!isIOS()) return;
  try {
    await native!.setAuthContext(
      params.token ?? null,
      params.apiBase ?? null,
      params.deviceId ?? null,
      params.userId ?? null,
    );
  } catch {
    /* Best-effort — never block the JS auth flow on this. */
  }
}

export async function clearSiriAuthContext(): Promise<void> {
  if (!isIOS()) return;
  try {
    await native!.clearAuthContext();
  } catch {
    /* swallow */
  }
}

export async function requestNotificationsPermission(): Promise<boolean> {
  if (!isIOS()) return false;
  try {
    return await native!.requestNotificationsAuthorization();
  } catch {
    return false;
  }
}

export async function requestRemindersPermission(): Promise<boolean> {
  if (!isIOS()) return false;
  try {
    return await native!.requestRemindersAuthorization();
  } catch {
    return false;
  }
}

/**
 * Schedule an iOS alarm. Tries AlarmKit (iOS 26+) and falls back to a
 * UNUserNotificationCenter notification. Returns the native binding so the
 * caller can persist it on the backend alarm row (PATCH /api/alarms/:id).
 */
export async function scheduleLocalAlarm(params: {
  triggerAtIso: string;
  label: string;
  snoozeMinutes?: number;
}): Promise<NativeBinding | null> {
  if (!isIOS()) return null;
  try {
    return await native!.scheduleLocalAlarm(
      params.triggerAtIso,
      params.label,
      params.snoozeMinutes ?? 9,
    );
  } catch {
    return null;
  }
}

export async function scheduleLocalTimer(params: {
  durationSeconds: number;
  label?: string | null;
}): Promise<NativeBinding | null> {
  if (!isIOS()) return null;
  try {
    return await native!.scheduleLocalTimer(params.durationSeconds, params.label ?? null);
  } catch {
    return null;
  }
}

export async function cancelLocalSchedule(binding: NativeBinding): Promise<void> {
  if (!isIOS()) return;
  try {
    await native!.cancelLocalSchedule(binding.nativeId, binding.nativeKind);
  } catch {
    /* swallow */
  }
}

export async function addAppleReminder(params: {
  title: string;
  notes?: string | null;
  dueDateIso?: string | null;
  listName?: string | null;
}): Promise<AppleReminderResult | null> {
  if (!isIOS()) return null;
  try {
    return await native!.addAppleReminder(
      params.title,
      params.notes ?? null,
      params.dueDateIso ?? null,
      params.listName ?? null,
    );
  } catch {
    return null;
  }
}
