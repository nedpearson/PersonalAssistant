import { useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Linking,
  Alert,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useExecuteVoiceCommand, useListVoiceCaptures } from "@workspace/api-client-react";

const SUGGESTIONS = [
  "We need carrots",
  "Add soccer practice tomorrow at 5",
  "Remind me to pay insurance Friday",
  "Order Canes 3 Finger Combo with 2 toasts",
  "Order groceries from DoorDash",
  "Reorder my usual lunch",
  "Open my DoorDash draft",
];

export default function VoiceScreen() {
  const colors = useColors();
  const [text, setText] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [intent, setIntent] = useState<string | null>(null);
  const captures = useListVoiceCaptures({ limit: 10 });
  const command = useExecuteVoiceCommand({
    mutation: {
      onSuccess: (res) => {
        setReply(res.spokenReply);
        setIntent(res.intent);
        setDeepLink(res.deepLink ?? null);
        setText("");
        captures.refetch();
      },
      onError: (err) => {
        Alert.alert("Voice command failed", String((err as Error).message ?? err));
      },
    },
  });

  function send(input?: string) {
    const value = (input ?? text).trim();
    if (!value) return;
    setReply(null);
    setDeepLink(null);
    setIntent(null);
    command.mutate({ data: { text: value, source: "mobile" } });
  }

  function openDeepLink() {
    if (!deepLink) return;
    Linking.openURL(deepLink).catch(() => Alert.alert("Couldn't open link"));
  }

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <View style={[styles.iconWrap, { backgroundColor: colors.primary + "12", borderColor: colors.primary + "30" }]}>
        <Feather name="mic" size={36} color={colors.primary} />
      </View>
      <Text style={[styles.title, { color: colors.foreground }]}>Voice Master</Text>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
        Type or speak a command. I'll classify it and route it to the right place.
      </Text>

      <View style={[styles.inputBox, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="e.g. We need carrots"
          placeholderTextColor={colors.mutedForeground}
          style={[styles.input, { color: colors.foreground }]}
          multiline
          editable={!command.isPending}
        />
        <Pressable
          onPress={() => send()}
          disabled={command.isPending || !text.trim()}
          style={[
            styles.sendBtn,
            { backgroundColor: colors.primary, opacity: command.isPending || !text.trim() ? 0.5 : 1 },
          ]}
        >
          {command.isPending ? (
            <ActivityIndicator color={colors.background} />
          ) : (
            <Feather name="send" size={18} color={colors.background} />
          )}
        </Pressable>
      </View>

      {reply ? (
        <View style={[styles.replyBox, { borderColor: colors.border, backgroundColor: colors.card }]}>
          {intent ? (
            <View style={[styles.intentChip, { backgroundColor: colors.primary + "15" }]}>
              <Text style={[styles.intentText, { color: colors.primary }]}>{intent}</Text>
            </View>
          ) : null}
          <Text style={[styles.replyText, { color: colors.foreground }]}>{reply}</Text>
          {deepLink ? (
            <Pressable onPress={openDeepLink} style={[styles.deepLinkBtn, { borderColor: colors.primary }]}>
              <Feather name="external-link" size={14} color={colors.primary} />
              <Text style={[styles.deepLinkText, { color: colors.primary }]}>Open</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Text style={[styles.section, { color: colors.mutedForeground }]}>Try saying</Text>
      <View style={styles.chips}>
        {SUGGESTIONS.map((s) => (
          <Pressable
            key={s}
            onPress={() => send(s)}
            disabled={command.isPending}
            style={[styles.chip, { borderColor: colors.border, backgroundColor: colors.card }]}
          >
            <Text style={[styles.chipText, { color: colors.foreground }]}>{s}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={[styles.section, { color: colors.mutedForeground }]}>Recent captures</Text>
      {captures.data?.captures && captures.data.captures.length > 0 ? (
        captures.data.captures.map((c) => (
          <View key={c.id} style={[styles.capture, { borderColor: colors.border }]}>
            <Text style={[styles.captureText, { color: colors.foreground }]} numberOfLines={2}>
              {c.transcript}
            </Text>
            {c.intent ? (
              <Text style={[styles.captureIntent, { color: colors.mutedForeground }]}>{c.intent}</Text>
            ) : null}
          </View>
        ))
      ) : (
        <Text style={[styles.empty, { color: colors.mutedForeground }]}>No captures yet.</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 110, gap: 12, alignItems: "stretch" },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginTop: 8,
  },
  title: { fontSize: 22, fontFamily: "Inter_700Bold", textAlign: "center", marginTop: 8 },
  subtitle: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 19, marginBottom: 8 },
  inputBox: { borderWidth: 1, borderRadius: 12, padding: 8, flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: { flex: 1, fontSize: 15, fontFamily: "Inter_400Regular", paddingHorizontal: 8, paddingVertical: 8, minHeight: 44 },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  replyBox: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  intentChip: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  intentText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  replyText: { fontSize: 15, fontFamily: "Inter_500Medium", lineHeight: 21 },
  deepLinkBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  deepLinkText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  section: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.6, textTransform: "uppercase", marginTop: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  chipText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  capture: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 4 },
  captureText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  captureIntent: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  empty: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", paddingVertical: 20 },
});
