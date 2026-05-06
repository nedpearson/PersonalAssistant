const ACCESS_KEY = "lf_access";
const REFRESH_KEY = "lf_refresh";

export const tokenStorage = {
  getAccess(): string | null {
    try { return localStorage.getItem(ACCESS_KEY); } catch { return null; }
  },
  getRefresh(): string | null {
    try { return localStorage.getItem(REFRESH_KEY); } catch { return null; }
  },
  set(access: string, refresh: string): void {
    try {
      localStorage.setItem(ACCESS_KEY, access);
      localStorage.setItem(REFRESH_KEY, refresh);
    } catch { /* ignore */ }
  },
  clear(): void {
    try {
      localStorage.removeItem(ACCESS_KEY);
      localStorage.removeItem(REFRESH_KEY);
    } catch { /* ignore */ }
  },
};
