import { View, Text, StyleSheet } from "react-native";

type Status = string;

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  pending: { bg: "#fef3c7", text: "#b45309" },
  active: { bg: "#d1fae5", text: "#065f46" },
  done: { bg: "#f4f4f5", text: "#71717a" },
  error: { bg: "#fee2e2", text: "#b91c1c" },
  syncing: { bg: "#dbeafe", text: "#1d4ed8" },
  "coming-soon": { bg: "#ede9fe", text: "#7c3aed" },
  new: { bg: "#e0e7ff", text: "#4338ca" },
  draft: { bg: "#f4f4f5", text: "#6b7280" },
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  active: "Active",
  done: "Done",
  error: "Error",
  syncing: "Syncing",
  "coming-soon": "Coming soon",
  new: "New",
  draft: "Draft",
};

interface StatusBadgeProps {
  status: Status;
  label?: string;
  style?: object;
}

export function StatusBadge({ status, label, style }: StatusBadgeProps) {
  const config = STATUS_STYLES[status] ?? { bg: "#f4f4f5", text: "#6b7280" };
  const text = label ?? STATUS_LABELS[status] ?? status;
  return (
    <View style={[styles.badge, { backgroundColor: config.bg }, style]}>
      <Text style={[styles.text, { color: config.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  text: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
  },
});
