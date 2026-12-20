"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, refreshAccessToken, setAccessToken } from "./api";
import type { AuthResponse, Role, User } from "./types";

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: Exclude<Role, "staff">;
  phone?: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
  applySession: (session: AuthResponse) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const applySession = useCallback((session: AuthResponse) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
  }, []);

  // Restore the session from the refresh cookie on first load.
  useEffect(() => {
    refreshAccessToken()
      .then(async (token) => {
        if (!token) return;
        const { user } = await api<{ user: User }>("/auth/me");
        setUser(user);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await api<AuthResponse>("/auth/login", { method: "POST", body: { email, password } });
      applySession(session);
      return session.user;
    },
    [applySession],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const session = await api<AuthResponse>("/auth/register", { method: "POST", body: input });
      applySession(session);
      return session.user;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    setAccessToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, applySession }),
    [user, loading, login, register, logout, applySession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** Where a user should land after login. */
export function homeFor(user: User): string {
  if (user.role === "customer") return "/my-bookings";
  return user.businessId ? "/dashboard" : "/onboarding";
}
