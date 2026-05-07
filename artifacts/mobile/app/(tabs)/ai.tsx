import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useState, useRef, useCallback, useEffect } from "react";
import { useColors } from "@/hooks/useColors";
import {
  useListOpenaiConversations,
  useCreateOpenaiConversation,
  useDeleteOpenaiConversation,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import type { OpenaiConversation } from "@workspace/api-client-react";
import { getBaseUrl } from "@workspace/api-client-react";
import AsyncStorage from "@react-native-async-storage/async-storage";

async function getToken(): Promise<string> {
  return (await AsyncStorage.getItem("accessToken")) ?? "";
}

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}

async function* streamChat(
  conversationId: number,
  content: string,
  token: string,
): AsyncGenerator<string> {
  const base = getBaseUrl();
  const res = await fetch(`${base}/openai/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ content }),
  });

  if (!res.ok || !res.body) throw new Error(`Request failed: ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("data: ")) {
        try {
          const json = JSON.parse(line.slice(6));
          if (json.content) yield json.content as string;
          if (json.done) return;
        } catch {
          // skip
        }
      }
    }
  }
}

const STARTERS = [
  "What's on my calendar today?",
  "Summarize my recent emails",
  "What do I have this week?",
  "Any important emails?",
];

function ActiveChat({
  conversation,
  colors,
  onBack,
}: {
  conversation: OpenaiConversation;
  colors: ReturnType<typeof useColors>;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");

    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setStreaming(true);
    const placeholder: ChatMsg = { role: "assistant", content: "", streaming: true };
    setMessages((prev) => [...prev, placeholder]);

    try {
      const token = await getToken();
      for await (const chunk of streamChat(conversation.id, text, token)) {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role === "assistant") {
            return [...prev.slice(0, -1), { ...last, content: last.content + chunk, streaming: true }];
          }
          return prev;
        });
        scrollRef.current?.scrollToEnd({ animated: false });
      }
    } catch {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === "assistant") {
          return [...prev.slice(0, -1), { ...last, content: "⚠️ Something went wrong.", streaming: false }];
        }
        return prev;
      });
    }

    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last?.role === "assistant") {
        return [...prev.slice(0, -1), { ...last, streaming: false }];
      }
      return prev;
    });
    setStreaming(false);
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [input, streaming, conversation.id]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [messages.length]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <Pressable onPress={onBack} style={[styles.backBtn, { borderBottomColor: colors.border }]}>
        <Text style={[styles.backText, { color: colors.primary }]}>← Back</Text>
        <Text style={[styles.convTitle, { color: colors.foreground }]} numberOfLines={1}>
          {conversation.title}
        </Text>
      </Pressable>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 }}
      >
        {messages.length === 0 && (
          <View style={styles.emptyChat}>
            <Text style={styles.emptyEmoji}>🤖</Text>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>Ask me anything</Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              I have context about your calendar and emails.
            </Text>
          </View>
        )}
        {messages.map((msg, i) => (
          <View key={i} style={[styles.bubbleRow, msg.role === "user" ? styles.userRow : styles.assistantRow]}>
            <View
              style={[
                styles.bubble,
                msg.role === "user"
                  ? [styles.userBubble, { backgroundColor: colors.primary }]
                  : [styles.assistantBubble, { backgroundColor: colors.card, borderColor: colors.border }],
              ]}
            >
              <Text
                style={[
                  styles.bubbleText,
                  { color: msg.role === "user" ? "#fff" : colors.foreground },
                ]}
              >
                {msg.content}
                {msg.streaming ? " ●" : ""}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.inputRow, { borderTopColor: colors.border, backgroundColor: colors.card }]}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask me anything…"
          placeholderTextColor={colors.mutedForeground}
          multiline
          editable={!streaming}
          style={[styles.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]}
        />
        <Pressable
          onPress={send}
          disabled={streaming || !input.trim()}
          style={[styles.sendBtn, { backgroundColor: colors.primary, opacity: streaming || !input.trim() ? 0.4 : 1 }]}
        >
          <Text style={styles.sendBtnText}>{streaming ? "…" : "↑"}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

export default function AiScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const { data: convList, isLoading } = useListOpenaiConversations();
  const createMutation = useCreateOpenaiConversation();
  const deleteMutation = useDeleteOpenaiConversation();
  const [selected, setSelected] = useState<OpenaiConversation | null>(null);

  const conversations = convList ?? [];

  const createNew = useCallback(
    async (title: string) => {
      const conv = await createMutation.mutateAsync({ data: { title } });
      await qc.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      setSelected(conv);
    },
    [createMutation, qc],
  );

  if (selected) {
    return <ActiveChat conversation={selected} colors={colors} onBack={() => setSelected(null)} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>AI Assistant</Text>
        <Pressable
          onPress={() => createNew(`Chat ${new Date().toLocaleTimeString()}`)}
          style={[styles.newBtn, { backgroundColor: colors.primary }]}
          disabled={createMutation.isPending}
        >
          <Text style={styles.newBtnText}>+ New</Text>
        </Pressable>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 }}>
        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : conversations.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>🤖</Text>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>LifeFlow AI</Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              Your personal assistant with context about your calendar and emails
            </Text>
            <View style={styles.starterGrid}>
              {STARTERS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => createNew(s)}
                  style={[styles.starterBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
                >
                  <Text style={[styles.starterText, { color: colors.mutedForeground }]}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <>
            <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>Recent Chats</Text>
            {conversations.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setSelected(c)}
                style={[styles.convRow, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.convRowTitle, { color: colors.foreground }]} numberOfLines={1}>
                    {c.title}
                  </Text>
                  <Text style={[styles.convRowDate, { color: colors.mutedForeground }]}>
                    {new Date(c.createdAt).toLocaleDateString()}
                  </Text>
                </View>
                <Text style={{ color: colors.mutedForeground }}>›</Text>
              </Pressable>
            ))}
            <View style={styles.starterGrid}>
              {STARTERS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => createNew(s)}
                  style={[styles.starterBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
                >
                  <Text style={[styles.starterText, { color: colors.mutedForeground }]}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1 },
  headerTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  newBtn: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  newBtnText: { color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  emptyState: { alignItems: "center", paddingTop: 40, gap: 8 },
  emptyChat: { alignItems: "center", paddingTop: 60, gap: 8 },
  emptyEmoji: { fontSize: 40 },
  emptyTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold" },
  emptySubtitle: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", maxWidth: 260 },
  starterGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  starterBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, width: "48%" },
  starterText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  sectionLabel: { fontSize: 12, fontFamily: "Inter_500Medium", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 },
  convRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 12, borderWidth: 1 },
  convRowTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  convRowDate: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  backText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  convTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", flex: 1 },
  bubbleRow: { flexDirection: "row" },
  userRow: { justifyContent: "flex-end" },
  assistantRow: { justifyContent: "flex-start" },
  bubble: { maxWidth: "80%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  userBubble: {},
  assistantBubble: { borderWidth: 1 },
  bubbleText: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 20 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1 },
  input: { flex: 1, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, fontFamily: "Inter_400Regular", maxHeight: 100 },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  sendBtnText: { color: "#fff", fontSize: 18, fontFamily: "Inter_700Bold" },
});
