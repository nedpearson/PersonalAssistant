/**
 * JS-side wrapper for the LifeFlowBridge native module.
 * Provides a clean TypeScript API for interacting with the native iOS
 * Siri/App Intents infrastructure from React Native.
 *
 * Usage:
 *   import { LifeFlowNative } from '../native/lifeFlowBridge';
 *   await LifeFlowNative.setAuthToken(jwt);
 */
import { NativeModules, Platform } from "react-native";

interface ILifeFlowBridge {
  setAuthToken(token: string): void;
  clearAuthToken(): void;
  setApiBaseURL(url: string): void;
  setUserId(userId: string): void;
  setDeviceId(deviceId: string): void;
  isAuthenticated(): Promise<boolean>;
  donateActivity(
    activityType: string,
    title: string,
    userInfo: Record<string, unknown>
  ): void;
  getPendingDeepLink(): Promise<string | null>;
  requestNotificationPermission(): Promise<boolean>;
  requestCalendarAccess(): Promise<boolean>;
  requestRemindersAccess(): Promise<boolean>;
}

/**
 * On iOS, the native module is available. On Android/web, we provide a
 * no-op stub so the app doesn't crash.
 */
const noop = () => {};
const noopAsync = () => Promise.resolve(false);
const noopAsyncNull = () => Promise.resolve(null);

const stub: ILifeFlowBridge = {
  setAuthToken: noop,
  clearAuthToken: noop,
  setApiBaseURL: noop,
  setUserId: noop,
  setDeviceId: noop,
  isAuthenticated: noopAsync,
  donateActivity: noop,
  getPendingDeepLink: noopAsyncNull,
  requestNotificationPermission: noopAsync,
  requestCalendarAccess: noopAsync,
  requestRemindersAccess: noopAsync,
};

export const LifeFlowNative: ILifeFlowBridge =
  Platform.OS === "ios" && NativeModules.LifeFlowBridge
    ? (NativeModules.LifeFlowBridge as ILifeFlowBridge)
    : stub;

/**
 * Call this after login to sync the auth state with native iOS.
 * This enables Siri App Intents to authenticate against the API.
 */
export async function syncNativeAuthState(params: {
  token: string;
  apiBaseURL: string;
  userId: string;
  deviceId: string;
}): Promise<void> {
  LifeFlowNative.setAuthToken(params.token);
  LifeFlowNative.setApiBaseURL(params.apiBaseURL);
  LifeFlowNative.setUserId(params.userId);
  LifeFlowNative.setDeviceId(params.deviceId);
}

/**
 * Call this on logout to clear the native auth state.
 */
export function clearNativeAuthState(): void {
  LifeFlowNative.clearAuthToken();
}

/**
 * Donate a user activity to Siri for proactive suggestions.
 * Call after the user performs key actions (add grocery, create event, etc.)
 */
export function donateSiriActivity(
  type: string,
  title: string,
  info: Record<string, unknown> = {}
): void {
  LifeFlowNative.donateActivity(type, title, info);
}
