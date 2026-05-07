import { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { useUpdateProfile, useChangePassword } from "@workspace/api-client-react";

export default function AccountScreen() {
  const { user, logout, refreshUser } = useAuth();
  const colors = useColors();
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();

  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");

  async function handleSaveProfile() {
    try {
      await updateProfile.mutateAsync({ data: { displayName: displayName || undefined } });
      await refreshUser();
      Alert.alert("Saved", "Profile updated.");
    } catch (err) {
      const msg =
        (err as { data?: { message?: string } })?.data?.message ??
        "Failed to update profile.";
      Alert.alert("Error", msg);
    }
  }

  async function handleChangePassword() {
    if (!currentPw || !newPw) {
      Alert.alert("Error", "Please fill in both password fields.");
      return;
    }
    try {
      await changePassword.mutateAsync({
        data: { currentPassword: currentPw, newPassword: newPw },
      });
      setCurrentPw("");
      setNewPw("");
      Alert.alert("Done", "Password changed successfully.");
    } catch (err) {
      const msg =
        (err as { data?: { message?: string } })?.data?.message ??
        "Failed to change password.";
      Alert.alert("Error", msg);
    }
  }

  function handleLogout() {
    Alert.alert("Sign out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: logout,
      },
    ]);
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <Text style={[styles.heading, { color: colors.foreground }]}>Account</Text>

      {/* Profile card */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.foreground }]}>Profile</Text>
        <Text style={[styles.label, { color: colors.mutedForeground }]}>Email</Text>
        <Text style={[styles.emailText, { color: colors.foreground }]}>{user?.email}</Text>

        <Text style={[styles.label, { color: colors.mutedForeground, marginTop: 12 }]}>
          Display name
        </Text>
        <TextInput
          style={[styles.input, { borderColor: colors.border, color: colors.foreground, backgroundColor: colors.background }]}
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Your name"
          placeholderTextColor={colors.mutedForeground}
        />
        <Pressable
          onPress={handleSaveProfile}
          disabled={updateProfile.isPending}
          style={[styles.btn, updateProfile.isPending && styles.btnDisabled]}
        >
          <Text style={styles.btnText}>
            {updateProfile.isPending ? "Saving…" : "Save profile"}
          </Text>
        </Pressable>
      </View>

      {/* Password card */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.foreground }]}>Change password</Text>

        <Text style={[styles.label, { color: colors.mutedForeground }]}>Current password</Text>
        <TextInput
          style={[styles.input, { borderColor: colors.border, color: colors.foreground, backgroundColor: colors.background }]}
          value={currentPw}
          onChangeText={setCurrentPw}
          secureTextEntry
          placeholder="Current password"
          placeholderTextColor={colors.mutedForeground}
        />

        <Text style={[styles.label, { color: colors.mutedForeground, marginTop: 12 }]}>
          New password
        </Text>
        <TextInput
          style={[styles.input, { borderColor: colors.border, color: colors.foreground, backgroundColor: colors.background }]}
          value={newPw}
          onChangeText={setNewPw}
          secureTextEntry
          placeholder="New password (min 8 chars)"
          placeholderTextColor={colors.mutedForeground}
        />
        <Pressable
          onPress={handleChangePassword}
          disabled={changePassword.isPending}
          style={[styles.btn, changePassword.isPending && styles.btnDisabled]}
        >
          <Text style={styles.btnText}>
            {changePassword.isPending ? "Changing…" : "Change password"}
          </Text>
        </Pressable>
      </View>

      {/* Sign out */}
      <Pressable onPress={handleLogout} style={[styles.outlineBtn, { borderColor: colors.border }]}>
        <Text style={[styles.outlineBtnText, { color: colors.foreground }]}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 110,
    gap: 16,
  },
  heading: {
    fontSize: 26,
    fontFamily: "Inter_700Bold",
    marginBottom: 4,
  },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  cardTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    marginBottom: 4,
  },
  emailText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  btn: {
    backgroundColor: "#18181b",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 14,
  },
  btnDisabled: { opacity: 0.5 },
  btnText: {
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  outlineBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
  },
  outlineBtnText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
});
