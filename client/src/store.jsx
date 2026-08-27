import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, TOKEN_KEY } from './api';

/* ------------------------------------------------------------------ auth */
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const me = await api.me();
      setUser(me.data);
      return me.data;
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (email, password) => {
    const res = await api.login({ email, password });
    localStorage.setItem(TOKEN_KEY, res.data.token);
    setUser(res.data.user);
    return res.data;
  }, []);

  const signInWithToken = useCallback((token, nextUser) => {
    localStorage.setItem(TOKEN_KEY, token);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      setUser,
      loading,
      login,
      logout,
      signInWithToken,
      refresh,
      isAdmin: user?.role === 'admin',
      isTrader: user?.role === 'trader',
      isViewer: user?.role === 'viewer',
      canTrade: user?.role === 'trader' || user?.role === 'admin',
    }),
    [user, loading, login, logout, signInWithToken, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/* ----------------------------------------------------------------- theme */
const ThemeContext = createContext(null);
const THEME_KEY = 'cp.theme';

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState(() => localStorage.getItem(THEME_KEY) || 'dark');

  useEffect(() => {
    localStorage.setItem(THEME_KEY, mode);
    document.documentElement.classList.toggle('dark', mode === 'dark');
    document.documentElement.classList.toggle('light', mode === 'light');
    document.documentElement.style.colorScheme = mode;
  }, [mode]);

  const value = useMemo(() => ({ mode, setMode, toggle: () => setMode((m) => (m === 'dark' ? 'light' : 'dark')) }), [mode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useThemeMode = () => useContext(ThemeContext);

/* ------------------------------------------------- live ticker over SSE */
const TickerContext = createContext(null);

export function TickerProvider({ children }) {
  const [ticker, setTicker] = useState({});
  const [connected, setConnected] = useState(false);
  const alertRef = useRef(null);

  useEffect(() => {
    let source;
    let closed = false;

    const connect = () => {
      source = new EventSource('/api/market/stream');
      source.onopen = () => setConnected(true);
      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === 'ticker') {
            setTicker(Object.fromEntries(payload.data.map((t) => [t.symbol, t])));
          }
          if (payload.type === 'alert') alertRef.current?.(payload.data);
        } catch {
          /* ignore malformed frames */
        }
      };
      source.onerror = () => {
        setConnected(false);
        source.close();
        if (!closed) setTimeout(connect, 5000);
      };
    };

    connect();
    return () => {
      closed = true;
      source?.close();
    };
  }, []);

  const value = useMemo(
    () => ({
      ticker,
      connected,
      priceOf: (symbol) => ticker[symbol]?.price ?? null,
      onAlert: (fn) => {
        alertRef.current = fn;
      },
      list: Object.values(ticker),
    }),
    [ticker, connected]
  );

  return <TickerContext.Provider value={value}>{children}</TickerContext.Provider>;
}

export const useTicker = () => useContext(TickerContext);

/* ------------------------------------------------------- fetch-on-mount */
export function useAsync(fn, deps = [], { immediate = true } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(immediate);
  const [error, setError] = useState(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const out = await fnRef.current();
      setData(out);
      return out;
    } catch (err) {
      setError(err.friendlyMessage || 'Request failed');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (immediate) reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, loading, error, reload, setData };
}
