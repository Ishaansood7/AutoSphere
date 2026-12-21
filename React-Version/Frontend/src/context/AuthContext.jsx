import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  clearAccessToken,
  setAccessToken,
  setSessionCallbacks,
} from '../services/api';
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  refreshSession,
  registerUser,
} from '../services/authServices';

const AuthContext = createContext(null);

const PUBLIC_AUTH_ROUTES = [
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
];

let bootHydrationPromise = null;

async function hydrateInitialSession() {
  if (!bootHydrationPromise) {
    bootHydrationPromise = (async () => {
      try {
        const refreshed = await refreshSession();
        if (!refreshed?.token) {
          return { token: '', user: null };
        }
        setAccessToken(refreshed.token);
        const me = await getCurrentUser();
        return {
          token: refreshed.token,
          user: me?.user || refreshed.user || null,
        };
      } catch {
        clearAccessToken();
        return { token: '', user: null };
      } finally {
        // Allow future re-hydration tests/remounts once settled.
        setTimeout(() => {
          bootHydrationPromise = null;
        }, 0);
      }
    })();
  }
  return bootHydrationPromise;
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const locationRef = useRef(location);

  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  const [user, setUser] = useState(null);
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [postLogoutState, setPostLogoutState] = useState(null);

  const handleUnauthorized = useCallback(() => {
    clearAccessToken();
    setToken('');
    setUser(null);

    const currentPath = locationRef.current.pathname;
    const isAuthScreen = PUBLIC_AUTH_ROUTES.some(
      (route) => currentPath.toLowerCase() === route
    );
    if (!isAuthScreen) {
      const intended = `${currentPath}${locationRef.current.search || ''}`;
      navigate(`/login?next=${encodeURIComponent(intended)}`, { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    setSessionCallbacks({
      onRefreshed: ({ token: nextToken, user: nextUser }) => {
        setToken(nextToken || '');
        if (nextUser) {
          setUser(nextUser);
        }
      },
      onUnauthorized: handleUnauthorized,
    });

    return () => {
      setSessionCallbacks({ onRefreshed: null, onUnauthorized: null });
    };
  }, [handleUnauthorized]);

  useEffect(() => {
    let active = true;

    // Purge any leftover Phase 0 mock localStorage keys.
    try {
      localStorage.removeItem('autosphere_user');
      localStorage.removeItem('autosphere_token');
    } catch {
      // Ignore storage access errors in restricted contexts.
    }

    hydrateInitialSession().then((session) => {
      if (!active) return;
      setToken(session.token);
      setUser(session.user);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    setPostLogoutState(null);
    const data = await loginUser(credentials);
    const nextToken = data?.token || '';
    setAccessToken(nextToken);
    setToken(nextToken);
    setUser(data?.user || null);
    return data?.user || null;
  }, []);

  const register = useCallback(async (payload) => {
    setPostLogoutState(null);
    const data = await registerUser(payload);
    const nextToken = data?.token || '';
    setAccessToken(nextToken);
    setToken(nextToken);
    setUser(data?.user || null);
    return data?.user || null;
  }, []);

  const logout = useCallback(async (redirectTo = '/') => {
    try {
      await logoutUser();
    } finally {
      clearAccessToken();
      if (redirectTo) {
        setPostLogoutState({ to: redirectTo, fromPath: locationRef.current.pathname });
        navigate(redirectTo, { replace: true });
      }
      setToken('');
      setUser(null);
    }
  }, [navigate]);

  const refreshUser = useCallback(async () => {
    const data = await getCurrentUser();
    if (data?.user) {
      setUser(data.user);
      return data.user;
    }
    return null;
  }, []);

  const postLogoutRedirect =
    postLogoutState && location.pathname === postLogoutState.fromPath
      ? postLogoutState.to
      : null;

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      postLogoutRedirect,
      isAuthenticated: Boolean(user && token),
      isAdmin: user?.role === 'admin',
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, token, loading, postLogoutRedirect, login, register, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
