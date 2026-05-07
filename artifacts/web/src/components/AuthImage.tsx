import { useEffect, useState } from "react";
import { tokenStorage } from "@/lib/tokens";

interface AuthImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src: string;
  fallback?: React.ReactNode;
}

export function AuthImage({ src, fallback, alt = "", ...rest }: AuthImageProps) {
  const [resolved, setResolved] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setError(false);
    setResolved(null);

    if (!src) {
      setError(true);
      return;
    }

    if (src.startsWith("data:") || src.startsWith("blob:")) {
      setResolved(src);
      return;
    }

    const isStorageObject =
      src.startsWith("/objects/") ||
      src.includes("/api/storage/objects/") ||
      src.startsWith("/api/storage/public-objects/");

    if (!isStorageObject) {
      setResolved(src);
      return;
    }

    const url = src.startsWith("/objects/") ? `/api/storage${src}` : src;
    const token = tokenStorage.getAccess();

    (async () => {
      try {
        const res = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setResolved(createdUrl);
      } catch {
        if (!cancelled) setError(true);
      }
    })();

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src]);

  if (error) return <>{fallback ?? null}</>;
  if (!resolved) return <>{fallback ?? null}</>;
  return <img src={resolved} alt={alt} {...rest} />;
}
