import { NativeModules, Platform } from "react-native";

interface LifeFlowBridgeModule {
  setAuthContext(
    token: string | null,
    apiBase: string | null,
    deviceId: string | null,
    userId: string | null,
  ): Promise<void>;
  clearAuthContext(): Promise<void>;
}

const native: LifeFlowBridgeModule | undefined = NativeModules.LifeFlowBridge;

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
  if (Platform.OS !== "ios" || !native) return;
  try {
    await native.setAuthContext(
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
  if (Platform.OS !== "ios" || !native) return;
  try {
    await native.clearAuthContext();
  } catch {
    /* swallow */
  }
}
