'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, ApiError } from './api-client';
import { setDateFormat } from './dates';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  accountType: string;
  // Set for client portal / vendor portal logins. Optional because a session
  // stored before these existed won't have them until the next sign-in.
  clientId?: string | null;
  contractorId?: string | null;
  /** How this person reads dates (M-07); DD/MM/YYYY when not set. */
  dateFormat?: string;
  /** A hotel operator's login (29 Nov 2026): works in the operator portal. */
  operator?: boolean;
}

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

interface LoginResponse extends TokenPair {
  user: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  accessToken: string | null;
  loading: boolean;
  login: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  logout: () => void;
  authedFetch: <T>(
    path: string,
    options?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; formData?: FormData; onUploadProgress?: (fraction: number) => void },
  ) => Promise<T>;
}

const ACCESS_KEY = 'setjeka_access_token';
const REFRESH_KEY = 'setjeka_refresh_token';
const USER_KEY = 'setjeka_user';

type StorageKind = 'local' | 'session';

function getStorage(kind: StorageKind): Storage {
  return kind === 'local' ? localStorage : sessionStorage;
}

function clearStorage(kind: StorageKind) {
  const store = getStorage(kind);
  store.removeItem(ACCESS_KEY);
  store.removeItem(REFRESH_KEY);
  store.removeItem(USER_KEY);
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [storageKind, setStorageKind] = useState<StorageKind>('local');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      // Session storage is per-tab, so a "not remembered" login in this tab
      // takes priority over a "remembered" one sitting in localStorage.
      for (const kind of ['session', 'local'] as const) {
        const store = getStorage(kind);
        const storedAccess = store.getItem(ACCESS_KEY);
        const storedRefresh = store.getItem(REFRESH_KEY);
        const storedUser = store.getItem(USER_KEY);
        if (storedAccess && storedRefresh && storedUser) {
          setStorageKind(kind);
          setAccessToken(storedAccess);
          setRefreshToken(storedRefresh);
          const u = JSON.parse(storedUser) as AuthUser;
          setDateFormat(u.dateFormat);
          setUser(u);
          // A session stored before the date setting existed, or changed on
          // another device: read it again (M-07).
          apiFetch<AuthUser | null>('/auth/me', { accessToken: storedAccess })
            .then((me) => {
              if (me && me.dateFormat !== u.dateFormat) {
                const next = { ...u, dateFormat: me.dateFormat };
                setDateFormat(next.dateFormat);
                store.setItem(USER_KEY, JSON.stringify(next));
                setUser(next);
              }
            })
            .catch(() => undefined);
          break;
        }
      }
    } catch {
      // localStorage/sessionStorage unavailable (private mode, etc.) - fall through to logged-out state
    } finally {
      setLoading(false);
    }
  }, []);

  const persist = useCallback((tokens: TokenPair, nextUser: AuthUser, kind: StorageKind) => {
    clearStorage(kind === 'local' ? 'session' : 'local');
    const store = getStorage(kind);
    store.setItem(ACCESS_KEY, tokens.accessToken);
    store.setItem(REFRESH_KEY, tokens.refreshToken);
    store.setItem(USER_KEY, JSON.stringify(nextUser));
    setDateFormat(nextUser.dateFormat);
    setStorageKind(kind);
    setAccessToken(tokens.accessToken);
    setRefreshToken(tokens.refreshToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    clearStorage('local');
    clearStorage('session');
    // The sign-off reminder shows again at the next sign-in.
    try {
      sessionStorage.removeItem('setjeka.signoffReminder.dismissed');
    } catch {
      /* storage blocked */
    }
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
    router.push('/login');
  }, [router]);

  const login = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      const res = await apiFetch<LoginResponse>('/auth/login', {
        method: 'POST',
        body: { email, password, rememberMe },
      });
      persist(res, res.user, rememberMe ? 'local' : 'session');
    },
    [persist],
  );

  const authedFetch = useCallback(
    async <T,>(
      path: string,
      options: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; formData?: FormData; onUploadProgress?: (fraction: number) => void } = {},
    ): Promise<T> => {
      try {
        return await apiFetch<T>(path, { ...options, accessToken });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401 && refreshToken) {
          const refreshed = await apiFetch<TokenPair>('/auth/refresh', { method: 'POST', body: { refreshToken } }).catch(() => null);
          if (refreshed && user) {
            persist(refreshed, user, storageKind);
            return apiFetch<T>(path, { ...options, accessToken: refreshed.accessToken });
          }
        }
        if (err instanceof ApiError && err.status === 401) logout();
        throw err;
      }
    },
    [accessToken, refreshToken, user, storageKind, persist, logout],
  );

  const value = useMemo(
    () => ({ user, accessToken, loading, login, logout, authedFetch }),
    [user, accessToken, loading, login, logout, authedFetch],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
