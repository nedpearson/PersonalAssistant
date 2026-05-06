import { router } from "expo-router";
import * as Linking from "expo-linking";

/**
 * Convert a `lifeflow://...` URL emitted by Siri App Intents (or our backend)
 * into an Expo Router push. All in-app sections live under `(tabs)`.
 */
export function handleDeepLink(url: string): boolean {
  if (!url) return false;

  if (url.startsWith("http://") || url.startsWith("https://")) {
    Linking.openURL(url).catch(() => {});
    return true;
  }

  if (!url.startsWith("lifeflow://")) return false;

  const path = url.replace(/^lifeflow:\/\//, "").replace(/^\/+/, "");
  const [section] = path.split("/");

  switch (section) {
    case "grocery":
    case "groceries":
      router.push("/(tabs)/groceries");
      return true;
    case "calendar":
      router.push("/(tabs)/calendar");
      return true;
    case "task":
    case "tasks":
      router.push("/(tabs)/tasks");
      return true;
    case "note":
    case "notes":
      router.push("/(tabs)/notes");
      return true;
    case "family":
      router.push("/(tabs)/family");
      return true;
    case "doordash":
      router.push("/(tabs)/doordash");
      return true;
    case "command":
    case "voice":
      router.push("/(tabs)/voice");
      return true;
    case "ai":
    case "inbox":
      router.push("/(tabs)/ai");
      return true;
    case "email":
    case "gmail":
      router.push("/(tabs)/email");
      return true;
    case "meals":
      router.push("/(tabs)/meals");
      return true;
    case "settings":
    case "account":
      router.push("/(tabs)/account");
      return true;
    case "alarm":
    case "alarms":
    case "timer":
    case "timers":
      router.push("/(tabs)/account");
      return true;
    case "today":
    case "dashboard":
    case "":
    default:
      router.push("/(tabs)");
      return true;
  }
}
