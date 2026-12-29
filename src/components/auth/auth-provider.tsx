"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import type { AuthSessionResponse, OwnProfile } from "@/lib/auth-types";

interface AuthContextValue {
  loading: boolean;
  authenticated: boolean;
  googleConfigured: boolean;
  profile: OwnProfile | null;
  unreadNotifications: number;
  refreshSession: () => Promise<AuthSessionResponse | null>;
  refreshUnreadCount: () => Promise<void>;
  setProfile: (profile: OwnProfile | null) => void;
  setUnreadNotifications: (count: number) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/notifications", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { unreadCount?: number };
      if (typeof data.unreadCount === "number") {
        setUnreadNotifications(data.unreadCount);
      }
    } catch {
      // Ignore transient offline errors
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/auth/session", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) {
        setProfile(null);
        setUnreadNotifications(0);
        return null;
      }
      const data = (await res.json()) as AuthSessionResponse;
      setGoogleConfigured(Boolean(data.googleConfigured));
      setProfile(data.profile ?? null);
      if (data.profile) {
        void refreshUnreadCount();
      } else {
        setUnreadNotifications(0);
      }
      return data;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshUnreadCount]);

  // Initial session hydration
  useEffect(() => {
    let active = true;
    fetch("/api/v1/auth/session", {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setProfile(null);
          return;
        }
        const data = (await res.json()) as AuthSessionResponse;
        if (!active) return;
        setGoogleConfigured(Boolean(data.googleConfigured));
        setProfile(data.profile ?? null);
        if (data.profile) {
          void refreshUnreadCount();
        }
      })
      .catch(() => {
        // Ignore transient offline errors
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshUnreadCount]);

  // Real presence heartbeat (30s interval + visibility + pagehide offline beacon)
  const userId = profile?.userId ?? null;
  useEffect(() => {
    if (!userId) return;

    const sendHeartbeat = () => {
      if (document.visibilityState === "hidden") return;
      void fetch("/api/v1/presence/heartbeat", {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
      }).catch(() => {});
    };

    const sendOffline = () => {
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/v1/presence/offline");
      } else {
        void fetch("/api/v1/presence/offline", {
          method: "POST",
          credentials: "same-origin",
          keepalive: true,
        }).catch(() => {});
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        sendHeartbeat();
        void refreshUnreadCount();
      }
    };

    sendHeartbeat();
    const hbInterval = window.setInterval(sendHeartbeat, 30_000);
    const notifInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshUnreadCount();
      }
    }, 25_000);

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", sendOffline);

    return () => {
      window.clearInterval(hbInterval);
      window.clearInterval(notifInterval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", sendOffline);
    };
  }, [userId, refreshUnreadCount]);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } finally {
      setProfile(null);
      setUnreadNotifications(0);
      router.push("/login");
      router.refresh();
    }
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        authenticated: Boolean(profile),
        googleConfigured,
        profile,
        unreadNotifications,
        refreshSession,
        refreshUnreadCount,
        setProfile,
        setUnreadNotifications,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
