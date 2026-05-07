import { BlurView } from "expo-blur";
import { Tabs } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { Platform, StyleSheet, View, useColorScheme } from "react-native";

import { useColors } from "@/hooks/useColors";

function ClassicTabLayout() {
  const colors = useColors();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const isIOS = Platform.OS === "ios";
  const isWeb = Platform.OS === "web";

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        headerShown: true,
        tabBarStyle: {
          position: "absolute",
          backgroundColor: isIOS ? "transparent" : colors.background,
          borderTopWidth: isWeb ? 1 : 0,
          borderTopColor: colors.border,
          elevation: 0,
          ...(isWeb ? { height: 84 } : {}),
        },
        tabBarBackground: () =>
          isIOS ? (
            <BlurView
              intensity={100}
              tint={isDark ? "dark" : "light"}
              style={StyleSheet.absoluteFill}
            />
          ) : isWeb ? (
            <View
              style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
            />
          ) : null,
      }}
    >
      {/* ── Visible tabs ── */}
      <Tabs.Screen
        name="index"
        options={{
          title: "Today",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="sun.max" tintColor={color} size={24} />
            ) : (
              <Feather name="sun" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="voice"
        options={{
          title: "Voice",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="mic" tintColor={color} size={24} />
            ) : (
              <Feather name="mic" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: "Calendar",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="calendar" tintColor={color} size={24} />
            ) : (
              <Feather name="calendar" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="groceries"
        options={{
          title: "Groceries",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="cart" tintColor={color} size={24} />
            ) : (
              <Feather name="shopping-cart" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: "More",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="ellipsis" tintColor={color} size={24} />
            ) : (
              <Feather name="grid" size={22} color={color} />
            ),
        }}
      />

      {/* ── Hidden screens (accessible from More) ── */}
      <Tabs.Screen name="email" options={{ tabBarButton: () => null, title: "Gmail" }} />
      <Tabs.Screen name="ai" options={{ tabBarButton: () => null, title: "AI Inbox" }} />
      <Tabs.Screen name="account" options={{ tabBarButton: () => null, title: "Settings" }} />
      <Tabs.Screen name="tasks" options={{ tabBarButton: () => null, title: "Tasks" }} />
      <Tabs.Screen name="meals" options={{ tabBarButton: () => null, title: "Meals" }} />
      <Tabs.Screen name="doordash" options={{ tabBarButton: () => null, title: "DoorDash" }} />
      <Tabs.Screen name="notes" options={{ tabBarButton: () => null, title: "Notes" }} />
      <Tabs.Screen name="family" options={{ tabBarButton: () => null, title: "Family" }} />
    </Tabs>
  );
}

let NativeTabLayout: React.ComponentType | null = null;

try {
  const glassEffect = require("expo-glass-effect");
  const nativeTabs = require("expo-router/unstable-native-tabs");
  if (glassEffect.isLiquidGlassAvailable?.()) {
    const { NativeTabs, Icon, Label } = nativeTabs;
    NativeTabLayout = function NativeTabLayoutInner() {
      return (
        <NativeTabs>
          <NativeTabs.Trigger name="index">
            <Icon sf={{ default: "sun.max", selected: "sun.max.fill" }} />
            <Label>Today</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="voice">
            <Icon sf={{ default: "mic", selected: "mic.fill" }} />
            <Label>Voice</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="calendar">
            <Icon sf={{ default: "calendar", selected: "calendar.fill" }} />
            <Label>Calendar</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="groceries">
            <Icon sf={{ default: "cart", selected: "cart.fill" }} />
            <Label>Groceries</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="more">
            <Icon sf={{ default: "ellipsis", selected: "ellipsis" }} />
            <Label>More</Label>
          </NativeTabs.Trigger>
          {/* Hidden routes — accessible via router.navigate from More */}
          <NativeTabs.Trigger name="email" hidden />
          <NativeTabs.Trigger name="ai" hidden />
          <NativeTabs.Trigger name="account" hidden />
          <NativeTabs.Trigger name="tasks" hidden />
          <NativeTabs.Trigger name="meals" hidden />
          <NativeTabs.Trigger name="doordash" hidden />
          <NativeTabs.Trigger name="notes" hidden />
          <NativeTabs.Trigger name="family" hidden />
        </NativeTabs>
      );
    };
  }
} catch {
  // expo-glass-effect or unstable-native-tabs not available
}

export default function TabLayout() {
  if (NativeTabLayout) {
    return <NativeTabLayout />;
  }
  return <ClassicTabLayout />;
}
