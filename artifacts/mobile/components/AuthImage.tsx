import { useEffect, useState } from "react";
import { Image, type ImageProps, type ImageStyle, type StyleProp, View } from "react-native";
import { getStoredAccessToken } from "@/context/AuthContext";

interface AuthImageProps extends Omit<ImageProps, "source"> {
  src: string;
  fallback?: React.ReactNode;
  style?: StyleProp<ImageStyle>;
}

const apiBase =
  process.env.EXPO_PUBLIC_API_URL ||
  (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "");

export function AuthImage({ src, fallback, style, ...rest }: AuthImageProps) {
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState(false);

  const isStorageObject =
    src.startsWith("/objects/") ||
    src.includes("/api/storage/objects/") ||
    src.startsWith("/api/storage/public-objects/");

  const isData = src.startsWith("data:");

  useEffect(() => {
    let cancelled = false;
    setError(false);

    if (isData || !isStorageObject) {
      setHeaders({});
      return;
    }

    (async () => {
      const token = await getStoredAccessToken();
      if (cancelled) return;
      setHeaders(token ? { Authorization: `Bearer ${token}` } : {});
    })();

    return () => {
      cancelled = true;
    };
  }, [src, isData, isStorageObject]);

  if (error) {
    return <>{fallback ?? null}</>;
  }

  if (headers === null) {
    return <View style={style} />;
  }

  let uri = src;
  if (!isData && isStorageObject) {
    if (src.startsWith("/objects/")) {
      uri = `${apiBase}/api/storage${src}`;
    } else if (src.startsWith("/api/")) {
      uri = `${apiBase}${src}`;
    }
  }

  return (
    <Image
      source={{ uri, headers }}
      style={style}
      onError={() => setError(true)}
      {...rest}
    />
  );
}
