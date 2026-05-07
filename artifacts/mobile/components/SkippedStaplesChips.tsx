import { useCallback, useState } from "react";
import { View, Text, Pressable, TextInput, StyleSheet, Alert, Linking } from "react-native";
import { Feather } from "@expo/vector-icons";
import {
  useAddItemToDoorDashDraft,
  useRemovePantryStaple,
} from "@workspace/api-client-react";

interface Props {
  draftId: string;
  skippedStaples: string[];
  onChanged?: () => void | Promise<void>;
}

function openMemoryPage() {
  const apiBase =
    process.env.EXPO_PUBLIC_API_URL ||
    (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "");
  const webBase = apiBase.replace(/\/api\/?$/, "").replace(/\/$/, "");
  const url = webBase ? `${webBase}/settings/memory` : "https://lifeflow.ai/settings/memory";
  Linking.openURL(url).catch(() => {
    Alert.alert(
      "Memory page",
      "Open LifeFlow on the web and go to Settings → Memory to manage learned pantry staples.",
    );
  });
}

export function SkippedStaplesChips({ draftId, skippedStaples, onChanged }: Props) {
  const addItemToDraft = useAddItemToDoorDashDraft();
  const removeStaple = useRemovePantryStaple();

  const [openName, setOpenName] = useState<string | null>(null);
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("");

  const close = useCallback(() => {
    setOpenName(null);
    setQty("1");
    setUnit("");
  }, []);

  const onPressChip = useCallback(
    (name: string) => {
      if (openName === name) {
        close();
      } else {
        setOpenName(name);
        setQty("1");
        setUnit("");
      }
    },
    [openName, close],
  );

  const handleAdd = useCallback(
    async (name: string) => {
      const qtyNum = Number(qty);
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        Alert.alert("Invalid quantity", "Quantity must be greater than 0.");
        return;
      }
      const unitTrimmed = unit.trim();
      try {
        await addItemToDraft.mutateAsync({
          draftId,
          data: {
            name,
            quantity: qtyNum,
            unit: unitTrimmed === "" ? null : unitTrimmed,
          },
        });
        await onChanged?.();
        close();
      } catch {
        Alert.alert("Error", "Couldn't add to draft. Please try again.");
      }
    },
    [qty, unit, addItemToDraft, draftId, onChanged, close],
  );

  const handleStop = useCallback(
    async (name: string) => {
      try {
        await removeStaple.mutateAsync({ name: encodeURIComponent(name) });
        await onChanged?.();
        close();
      } catch {
        Alert.alert("Error", "Couldn't update memory. Please try again.");
      }
    },
    [removeStaple, onChanged, close],
  );

  if (!skippedStaples || skippedStaples.length === 0) return null;
  const busy = addItemToDraft.isPending || removeStaple.isPending;

  return (
    <View style={styles.box} testID={`draft-skipped-staples-${draftId}`}>
      <View style={styles.header}>
        <Feather name="star" size={12} color="#b45309" />
        <Text style={styles.label}>You usually have this — skipped:</Text>
        <Pressable onPress={openMemoryPage} hitSlop={8}>
          <Text style={styles.link}>Manage</Text>
        </Pressable>
      </View>
      <View style={styles.chips}>
        {skippedStaples.map((name) => {
          const isOpen = openName === name;
          return (
            <Pressable
              key={name}
              onPress={() => onPressChip(name)}
              testID={`skipped-staple-chip-${draftId}-${name}`}
              style={[styles.chip, isOpen && styles.chipOpen]}
            >
              <Text style={styles.chipText}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
      {openName && (
        <View style={styles.editor} testID={`skipped-staple-menu-${draftId}-${openName}`}>
          <Text style={styles.editorTitle}>Add {openName} to draft</Text>
          <View style={styles.editorRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.editorLabel}>Quantity</Text>
              <TextInput
                value={qty}
                onChangeText={setQty}
                keyboardType="decimal-pad"
                testID={`skipped-staple-qty-${draftId}-${openName}`}
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.editorLabel}>Unit</Text>
              <TextInput
                value={unit}
                onChangeText={setUnit}
                placeholder="e.g. gallon"
                placeholderTextColor="#a8a29e"
                maxLength={32}
                testID={`skipped-staple-unit-${draftId}-${openName}`}
                style={styles.input}
              />
            </View>
          </View>
          <View style={styles.btnRow}>
            <Pressable
              disabled={busy}
              onPress={() => handleAdd(openName)}
              testID={`skipped-staple-add-${draftId}-${openName}`}
              style={[styles.addBtn, busy && { opacity: 0.5 }]}
            >
              <Text style={styles.addBtnText}>Add</Text>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={close}
              testID={`skipped-staple-cancel-${draftId}-${openName}`}
              style={[styles.cancelBtn, busy && { opacity: 0.5 }]}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
          <Pressable
            disabled={busy}
            onPress={() => handleStop(openName)}
            style={[styles.stopBtn, busy && { opacity: 0.5 }]}
          >
            <Text style={styles.stopBtnText}>Stop treating as a staple</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginTop: 6,
    backgroundColor: "#fffbeb",
    borderColor: "#fde68a",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 6 },
  label: { flex: 1, fontSize: 11, fontFamily: "Inter_500Medium", color: "#92400e" },
  link: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: "#b45309", textDecorationLine: "underline" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    backgroundColor: "#fff",
    borderColor: "#fde68a",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipOpen: { borderColor: "#f59e0b", backgroundColor: "#fef3c7" },
  chipText: { fontSize: 11, fontFamily: "Inter_500Medium", color: "#92400e" },
  editor: {
    marginTop: 4,
    backgroundColor: "#fff",
    borderColor: "#fde68a",
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    gap: 8,
  },
  editorTitle: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#78350f" },
  editorRow: { flexDirection: "row", gap: 8 },
  editorLabel: {
    fontSize: 10,
    fontFamily: "Inter_500Medium",
    color: "#78716c",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  input: {
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#1c1917",
    backgroundColor: "#fff",
  },
  btnRow: { flexDirection: "row", gap: 8 },
  addBtn: {
    flex: 1,
    backgroundColor: "#d97706",
    borderRadius: 6,
    paddingVertical: 7,
    alignItems: "center",
  },
  addBtnText: { color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 6,
    paddingVertical: 7,
    alignItems: "center",
    backgroundColor: "#fff",
  },
  cancelBtnText: { color: "#44403c", fontSize: 12, fontFamily: "Inter_500Medium" },
  stopBtn: { paddingTop: 6, borderTopWidth: 1, borderTopColor: "#fef3c7" },
  stopBtnText: { fontSize: 11, fontFamily: "Inter_400Regular", color: "#78716c" },
});
