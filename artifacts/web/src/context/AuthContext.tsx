import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { setAuthTokenGetter, customFetch } from "@workspace/api-client-react";
import { tokenStorage } from "@/lib/tokens";
import type { UserProfile, AuthResponse } from "@workspace/api-client-react";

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
  const refreshing = useRef(false);

  const tryRefresh = useCallback(async (): Promise<boolean> => {
    if (refreshing.current) return false;
    const rt = tokenStorage.getRefresh();
    if (!rt) return false;
    refreshing.current = true;
    try {
      const res = await customFetch<AuthResponse>("/api/auth/refresh", {
        method: "POST",
        body: JSON.stringify({ refreshToken: rt }),
        headers: { "Content-Type": "application/json" },
      });
      tokenStorage.set(res.accessToken, res.refreshToken);
      setState({ user: res.user, loading: false });
      return true;
    } catch {
      tokenStorage.clear();
      return false;
    } finally {
      refreshing.current = false;
    }
  }, []);

  useEffect(() => {
    setAuthTokenGetter(() => tokenStorage.getAccess());

    const at = tokenStorage.getAccess();
    if (!at) {
      setState({ user: null, loading: false });
      return;
    }

    customFetch<UserProfile>("/api/auth/me")
      .then((u) => setState({ user: u, loading: false }))
      .catch(async () => {
        const ok = await tryRefresh();
        if (!ok) setState({ user: null, loading: false });
      });
  }, [tryRefresh]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await customFetch<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, platform: "web" }),
      headers: { "Content-Type": "application/json" },
    });
    tokenStorage.set(res.accessToken, res.refreshToken);
    setState({ user: res.user, loading: false });
  }, []);

  const register = useCallback(async (
    email: string,
    password: string,
    displayName?: string,
  ) => {
    const res = await customFetch<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, displayName, platform: "web" }),
      headers: { "Content-Type": "application/json" },
    });
    tokenStorage.set(res.accessToken, res.refreshToken);
    setState({ user: res.user, loading: false });
  }, []);

  const logout = useCallback(async () => {
    const rt = tokenStorage.getRefresh();
    const at = tokenStorage.getAccess();
    tokenStorage.clear();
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
