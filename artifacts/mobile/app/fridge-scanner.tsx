import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Image,
} from "react-native";
import { useState } from "react";
import { Feather } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import {
  useAnalyzeFridgeScan,
  useGetFridgeScan,
  useConfirmScanItem,
  useRejectScanItem,
  getGetFridgeScanQueryKey,
  getListFridgeScansQueryKey,
  getListPantryItemsQueryKey,
} from "@workspace/api-client-react";
import type { FridgeDetectedItem } from "@workspace/api-client-react";

import { useColors } from "@/hooks/useColors";

function isAutoAdded(d: FridgeDetectedItem): boolean {
  return !!d.pantryItemId;
}

function confidenceLabel(c: number | null | undefined): string {
  if (c === null || c === undefined) return "—";
  return `${Math.round(c * 100)}%`;
}

function assessPhotoQuality(asset: ImagePicker.ImagePickerAsset): string | null {
  const w = asset.width ?? 0;
  const h = asset.height ?? 0;
  const minSide = Math.min(w, h);
  if (minSide > 0 && minSide < 600) {
    return "This photo looks low-resolution — try moving closer or using a better camera.";
  }
  const fileSize = asset.fileSize;
  if (fileSize && w > 0 && h > 0) {
    const bpp = fileSize / (w * h);
    if (bpp < 0.05) {
      return "This photo looks dark or blurry — consider retaking with more light.";
    }
  }
  return null;
}

function DetectedItemRow({
  scanId,
  item,
}: {
  scanId: string;
  item: FridgeDetectedItem;
}) {
  const colors = useColors();
  const qc = useQueryClient();
  const confirmMutation = useConfirmScanItem();
  const rejectMutation = useRejectScanItem();
  const autoAdded = isAutoAdded(item);

  function invalidate() {
    qc.invalidateQueries({ queryKey: getGetFridgeScanQueryKey(scanId) });
    qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey() });
    qc.invalidateQueries({ queryKey: getListFridgeScansQueryKey() });
  }

  function handleAccept() {
    confirmMutation.mutate(
      {
        id: scanId,
        itemId: item.id,
        data: {
          quantity: item.estimatedQuantity ?? 1,
          unit: item.unit ?? null,
        },
      },
      {
        onSuccess: invalidate,
        onError: () => Alert.alert("Couldn't add item", "Please try again."),
      },
    );
  }

  function handleReject() {
    rejectMutation.mutate(
      { id: scanId, itemId: item.id },
      {
        onSuccess: invalidate,
        onError: () => Alert.alert("Couldn't dismiss item", "Please try again."),
      },
    );
  }

  const badgeStyle = autoAdded
    ? {
        bg: "#dcfce7",
        border: "#86efac",
        fg: "#166534",
        icon: "check-circle" as const,
        label: "Added to pantry",
      }
    : {
        bg: "#fef3c7",
        border: "#fcd34d",
        fg: "#92400e",
        icon: "alert-circle" as const,
        label: "Needs review",
      };

  const busy = confirmMutation.isPending || rejectMutation.isPending;

  return (
    <View
      style={{
        paddingVertical: 10,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: colors.foreground,
              fontSize: 14,
              fontFamily: "Inter_600SemiBold",
            }}
          >
            {item.name}
          </Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 11, marginTop: 2 }}>
            {[
              item.category,
              item.estimatedQuantity != null
                ? `~${item.estimatedQuantity}${item.unit ? ` ${item.unit}` : ""}`
                : item.unit,
              `Confidence ${confidenceLabel(item.confidence)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            backgroundColor: badgeStyle.bg,
            borderColor: badgeStyle.border,
            borderWidth: 1,
            borderRadius: 999,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}
        >
          <Feather name={badgeStyle.icon} size={11} color={badgeStyle.fg} />
          <Text style={{ color: badgeStyle.fg, fontSize: 11, fontFamily: "Inter_500Medium" }}>
            {badgeStyle.label}
          </Text>
        </View>
      </View>

      {!autoAdded ? (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
          <TouchableOpacity
            onPress={handleAccept}
            disabled={busy}
            style={{
              flex: 1,
              backgroundColor: "#0ea5e9",
              opacity: busy ? 0.5 : 1,
              paddingVertical: 8,
              borderRadius: 8,
              alignItems: "center",
              flexDirection: "row",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Feather name="plus" size={12} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
              {confirmMutation.isPending ? "Adding…" : "Confirm"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleReject}
            disabled={busy}
            style={{
              backgroundColor: colors.muted,
              borderWidth: 1,
              borderColor: colors.border,
              opacity: busy ? 0.5 : 1,
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: 8,
              alignItems: "center",
              flexDirection: "row",
              gap: 6,
            }}
          >
            <Feather name="x" size={12} color={colors.foreground} />
            <Text style={{ color: colors.foreground, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
              Reject
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

export default function FridgeScannerScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const analyze = useAnalyzeFridgeScan();
  const [pendingAsset, setPendingAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [pendingSource, setPendingSource] = useState<"camera" | "library">("camera");
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const isScanning = analyze.isPending;

  const detailQuery = useGetFridgeScan(activeScanId ?? "", {
    query: {
      queryKey: getGetFridgeScanQueryKey(activeScanId ?? ""),
      enabled: !!activeScanId,
    },
  });

  async function pickFromCamera(): Promise<ImagePicker.ImagePickerAsset | null> {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "Camera access needed",
        "Enable camera access in Settings to scan your fridge.",
      );
      return null;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.6,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets[0]) return null;
    return result.assets[0];
  }

  async function pickFromLibrary(): Promise<ImagePicker.ImagePickerAsset | null> {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "Photo access needed",
        "Enable photo access in Settings to upload a fridge photo.",
      );
      return null;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.6,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets[0]) return null;
    return result.assets[0];
  }

  async function handleCamera() {
    if (isScanning) return;
    const asset = await pickFromCamera();
    if (!asset) return;
    setPendingSource("camera");
    setPendingAsset(asset);
  }

  async function handleLibrary() {
    if (isScanning) return;
    const asset = await pickFromLibrary();
    if (!asset) return;
    setPendingSource("library");
    setPendingAsset(asset);
  }

  async function handleRetake() {
    if (isScanning) return;
    const asset =
      pendingSource === "camera" ? await pickFromCamera() : await pickFromLibrary();
    if (!asset) {
      setPendingAsset(null);
      return;
    }
    setPendingAsset(asset);
  }

  async function runScan(asset: ImagePicker.ImagePickerAsset) {
    if (!asset.base64) {
      Alert.alert("Couldn't read photo", "Please try a different photo.");
      return;
    }
    const mime = asset.mimeType ?? "image/jpeg";
    const dataUrl = `data:${mime};base64,${asset.base64}`;
    try {
      const result = await analyze.mutateAsync({
        data: { imageBase64: dataUrl, source: "mobile" },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListFridgeScansQueryKey() }),
        qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey() }),
      ]);
      setActiveScanId(result.scan.id);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Couldn't analyze that photo. Please try again.";
      Alert.alert("Scan failed", message);
    }
  }

  async function handleConfirmScan() {
    if (!pendingAsset || isScanning) return;
    const asset = pendingAsset;
    setPendingAsset(null);
    await runScan(asset);
  }

  function handleCancelPreview() {
    if (isScanning) return;
    setPendingAsset(null);
  }

  const qualityWarning = pendingAsset ? assessPhotoQuality(pendingAsset) : null;

  const detected = detailQuery.data?.detectedItems ?? [];
  const autoAddedCount = detected.filter(isAutoAdded).length;
  const reviewCount = detected.length - autoAddedCount;

  return (
    <>
      <Stack.Screen options={{ title: "Fridge Scanner" }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
      >
        <View style={[styles.header, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Pressable onPress={() => router.back()} style={{ padding: 6, marginRight: 4 }}>
            <Feather name="arrow-left" size={18} color={colors.foreground} />
          </Pressable>
          <View style={[styles.iconBox, { backgroundColor: "#14b8a618" }]}>
            <Feather name="camera" size={18} color="#14b8a6" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.foreground }]}>Fridge Scanner</Text>
            <Text style={[styles.headerDesc, { color: colors.mutedForeground }]}>
              Snap a photo, let AI detect items, then confirm what to keep.
            </Text>
          </View>
        </View>

        {pendingAsset ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.foreground, marginBottom: 8 }]}>
              Preview
            </Text>
            <View
              style={{
                height: 240,
                borderRadius: 12,
                overflow: "hidden",
                backgroundColor: colors.muted,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Image
                source={{ uri: pendingAsset.uri }}
                style={{ width: "100%", height: "100%" }}
                resizeMode="contain"
              />
            </View>

            {qualityWarning ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 8,
                  padding: 10,
                  marginTop: 10,
                  borderRadius: 10,
                  backgroundColor: "#f59e0b18",
                  borderWidth: 1,
                  borderColor: "#f59e0b66",
                }}
              >
                <Feather name="alert-triangle" size={14} color="#b45309" style={{ marginTop: 1 }} />
                <Text style={{ flex: 1, color: colors.foreground, fontSize: 12, lineHeight: 16 }}>
                  {qualityWarning}
                </Text>
              </View>
            ) : null}

            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              <TouchableOpacity
                onPress={handleRetake}
                disabled={isScanning}
                style={{
                  flex: 1,
                  backgroundColor: colors.muted,
                  borderWidth: 1,
                  borderColor: colors.border,
                  opacity: isScanning ? 0.6 : 1,
                  paddingVertical: 12,
                  borderRadius: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <Feather
                  name={pendingSource === "camera" ? "camera" : "image"}
                  size={14}
                  color={colors.foreground}
                />
                <Text
                  style={{
                    color: colors.foreground,
                    fontSize: 13,
                    fontFamily: "Inter_600SemiBold",
                  }}
                >
                  Retake
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleCancelPreview}
                disabled={isScanning}
                style={{
                  backgroundColor: colors.muted,
                  borderWidth: 1,
                  borderColor: colors.border,
                  opacity: isScanning ? 0.6 : 1,
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Feather name="x" size={14} color={colors.foreground} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmScan}
                disabled={isScanning}
                style={{
                  flex: 1,
                  backgroundColor: "#14b8a6",
                  opacity: isScanning ? 0.6 : 1,
                  paddingVertical: 12,
                  borderRadius: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                {isScanning ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Feather name="check" size={14} color="#fff" />
                )}
                <Text style={{ color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" }}>
                  {isScanning ? "Scanning…" : "Scan this"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>
              {activeScanId ? "Scan something else" : "Start a scan"}
            </Text>
            <Text style={[styles.cardDesc, { color: colors.mutedForeground, marginBottom: 10 }]}>
              Take or upload a photo of your fridge or pantry. We'll auto-add the items we're sure about — review the rest below.
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity
                onPress={handleCamera}
                disabled={isScanning}
                style={{
                  flex: 1,
                  backgroundColor: "#14b8a6",
                  opacity: isScanning ? 0.6 : 1,
                  paddingVertical: 12,
                  borderRadius: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                {isScanning ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Feather name="camera" size={14} color="#fff" />
                )}
                <Text style={{ color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" }}>
                  {isScanning ? "Scanning…" : "Take photo"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleLibrary}
                disabled={isScanning}
                style={{
                  flex: 1,
                  backgroundColor: colors.muted,
                  borderWidth: 1,
                  borderColor: colors.border,
                  opacity: isScanning ? 0.6 : 1,
                  paddingVertical: 12,
                  borderRadius: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <Feather name="image" size={14} color={colors.foreground} />
                <Text
                  style={{
                    color: colors.foreground,
                    fontSize: 13,
                    fontFamily: "Inter_600SemiBold",
                  }}
                >
                  Upload photo
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {activeScanId ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconBox, { backgroundColor: "#14b8a618" }]}>
                <Feather name="list" size={16} color="#14b8a6" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.foreground }]}>Detected items</Text>
                {detailQuery.data?.scan.summary ? (
                  <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
                    {detailQuery.data.scan.summary}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
              <View
                style={[styles.statBox, { backgroundColor: "#dcfce7", borderColor: "#86efac" }]}
              >
                <Text style={{ color: "#166534", fontSize: 18, fontFamily: "Inter_700Bold" }}>
                  {autoAddedCount}
                </Text>
                <Text style={{ color: "#166534", fontSize: 11 }}>Auto-added</Text>
              </View>
              <View
                style={[styles.statBox, { backgroundColor: "#fef3c7", borderColor: "#fcd34d" }]}
              >
                <Text style={{ color: "#92400e", fontSize: 18, fontFamily: "Inter_700Bold" }}>
                  {reviewCount}
                </Text>
                <Text style={{ color: "#92400e", fontSize: 11 }}>Need review</Text>
              </View>
              <View
                style={[styles.statBox, { backgroundColor: colors.muted, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontSize: 18, fontFamily: "Inter_700Bold" }}>
                  {detected.length}
                </Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>Detected</Text>
              </View>
            </View>

            {detailQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 14 }} />
            ) : detected.length === 0 ? (
              <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 14 }}>
                Nothing was detected in this scan. Try a clearer, well-lit photo.
              </Text>
            ) : (
              <View style={{ marginTop: 8 }}>
                {detected.map((item) => (
                  <DetectedItemRow
                    key={item.id}
                    scanId={activeScanId}
                    item={item}
                  />
                ))}
              </View>
            )}
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>How it works</Text>
            <Text style={[styles.cardDesc, { color: colors.mutedForeground, marginTop: 4 }]}>
              1. Snap a clear, well-lit photo of your fridge or pantry shelf.{"\n"}
              2. AI detects each item and its rough quantity.{"\n"}
              3. High-confidence items are added to your pantry automatically.{"\n"}
              4. You confirm or reject the rest.
            </Text>
          </View>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  headerTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  headerDesc: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  cardTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  cardDesc: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  statBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
  },
});
