import { BlurView } from "expo-blur";
import { Tabs } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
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
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colors.background },
              ]}
            />
          ) : null,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="house" tintColor={color} size={24} />
            ) : (
              <Feather name="home" size={22} color={color} />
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
        name="email"
        options={{
          title: "Gmail",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="envelope" tintColor={color} size={24} />
            ) : (
              <Feather name="mail" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="ai"
        options={{
          title: "AI",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="sparkles" tintColor={color} size={24} />
            ) : (
              <Feather name="cpu" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: "Account",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="person.circle" tintColor={color} size={24} />
            ) : (
              <Feather name="user" size={22} color={color} />
            ),
        }}
      />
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
            <Icon sf={{ default: "house", selected: "house.fill" }} />
            <Label>Home</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="calendar">
            <Icon sf={{ default: "calendar", selected: "calendar.fill" }} />
            <Label>Calendar</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="email">
            <Icon sf={{ default: "envelope", selected: "envelope.fill" }} />
            <Label>Gmail</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="ai">
            <Icon sf={{ default: "sparkles", selected: "sparkles" }} />
            <Label>AI</Label>
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="account">
            <Icon sf={{ default: "person.circle", selected: "person.circle.fill" }} />
            <Label>Account</Label>
          </NativeTabs.Trigger>
        </NativeTabs>
      );
    };
  }
} catch {
  // expo-glass-effect or unstable-native-tabs not available in this environment
}

export default function TabLayout() {
  if (NativeTabLayout) {
    return <NativeTabLayout />;
  }
  return <ClassicTabLayout />;
}
