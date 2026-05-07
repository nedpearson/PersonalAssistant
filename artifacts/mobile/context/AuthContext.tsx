import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import * as SecureStore from "expo-secure-store";
import { customFetch, setAuthTokenGetter } from "@workspace/api-client-react";
import type { UserProfile, AuthResponse } from "@workspace/api-client-react";
import { setSiriAuthContext, clearSiriAuthContext } from "@/utils/siriBridge";

const apiBase =
  process.env.EXPO_PUBLIC_API_URL ||
  (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "");

async function syncSiri(token: string | null, userId: string | null) {
  const deviceId = await getOrCreateDeviceId();
  await setSiriAuthContext({ token, apiBase, deviceId, userId });
}

const ACCESS_KEY = "lf_access";
const REFRESH_KEY = "lf_refresh";
const DEVICE_ID_KEY = "lf_device_id";

export async function getStoredAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_KEY);
}

async function getStoredTokens() {
  const [at, rt] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_KEY),
    SecureStore.getItemAsync(REFRESH_KEY),
  ]);
  return { at, rt };
}

async function saveTokens(access: string, refresh: string) {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, access),
    SecureStore.setItemAsync(REFRESH_KEY, refresh),
  ]);
}

async function clearTokens() {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_KEY),
    SecureStore.deleteItemAsync(REFRESH_KEY),
  ]);
}

export async function getOrCreateDeviceId(): Promise<string> {
  let id = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!id) {
    id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await SecureStore.setItemAsync(DEVICE_ID_KEY, id);
  }
  return id;
}

interface AuthState {
  user: UserProfile | null;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  login(email: string, password: string): Promise<void>;
  register(email: string, password: string, displayName?: string): Promise<void>;
  logout(): Promise<void>;
  refreshUser(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, loading: true });
  const accessTokenRef = useRef<string | null>(null);
  const refreshing = useRef(false);

  const tryRefresh = useCallback(async (): Promise<boolean> => {
    if (refreshing.current) return false;
    const { rt } = await getStoredTokens();
    if (!rt) return false;
    refreshing.current = true;
    try {
      const res = await customFetch<AuthResponse>("/api/auth/refresh", {
        method: "POST",
        body: JSON.stringify({ refreshToken: rt }),
        headers: { "Content-Type": "application/json" },
      });
      accessTokenRef.current = res.accessToken;
      await saveTokens(res.accessToken, res.refreshToken);
      await syncSiri(res.accessToken, res.user.id);
      setState({ user: res.user, loading: false });
      return true;
    } catch {
      await clearTokens();
      accessTokenRef.current = null;
      return false;
    } finally {
      refreshing.current = false;
    }
  }, []);

  useEffect(() => {
    setAuthTokenGetter(() => accessTokenRef.current);

    getStoredTokens().then(async ({ at, rt }) => {
      if (!at) {
        setState({ user: null, loading: false });
        return;
      }
      accessTokenRef.current = at;
      try {
        const u = await customFetch<UserProfile>("/api/auth/me");
        await syncSiri(at, u.id);
        setState({ user: u, loading: false });
      } catch {
        if (rt) {
          const ok = await tryRefresh();
          if (!ok) setState({ user: null, loading: false });
        } else {
          setState({ user: null, loading: false });
        }
      }
    });
  }, [tryRefresh]);

  async function registerDevice(userId: string) {
    try {
      const deviceId = await getOrCreateDeviceId();
      await customFetch("/api/devices/register", {
        method: "POST",
        body: JSON.stringify({
          platform: "mobile",
          fingerprint: deviceId,
          name: "Mobile App",
        }),
        headers: { "Content-Type": "application/json" },
      });
    } catch {
      // Non-fatal
    }
  }

  const login = useCallback(async (email: string, password: string) => {
    const deviceId = await getOrCreateDeviceId();
    const res = await customFetch<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        platform: "mobile",
        deviceFingerprint: deviceId,
      }),
      headers: { "Content-Type": "application/json" },
    });
    accessTokenRef.current = res.accessToken;
    await saveTokens(res.accessToken, res.refreshToken);
    await syncSiri(res.accessToken, res.user.id);
    setState({ user: res.user, loading: false });
    await registerDevice(res.user.id);
  }, []);

  const register = useCallback(async (
    email: string,
    password: string,
    displayName?: string,
  ) => {
    const deviceId = await getOrCreateDeviceId();
    const res = await customFetch<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        displayName,
        platform: "mobile",
        deviceFingerprint: deviceId,
      }),
      headers: { "Content-Type": "application/json" },
    });
    accessTokenRef.current = res.accessToken;
    await saveTokens(res.accessToken, res.refreshToken);
    await syncSiri(res.accessToken, res.user.id);
    setState({ user: res.user, loading: false });
    await registerDevice(res.user.id);
  }, []);

  const logout = useCallback(async () => {
    const { at, rt } = await getStoredTokens();
    accessTokenRef.current = null;
    await clearTokens();
    await clearSiriAuthContext();
    setState({ user: null, loading: false });
    if (rt && at) {
      try {
        await customFetch("/api/auth/logout", {
          method: "POST",
          body: JSON.stringify({ refreshToken: rt }),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${at}`,
          },
        });
      } catch { /* best-effort */ }
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const u = await customFetch<UserProfile>("/api/auth/me");
    setState((s) => ({ ...s, user: u }));
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
