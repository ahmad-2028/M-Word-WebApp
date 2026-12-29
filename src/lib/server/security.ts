import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AVATAR_PRESETS } from "@/lib/auth-types";

export const DEFAULT_SESSION_COOKIE = "mw_session";

export function getSessionCookieName(): string {
  return process.env.SESSION_COOKIE_NAME || DEFAULT_SESSION_COOKIE;
}

export function ensureHttpsInProduction(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (process.env.NODE_ENV !== "production") return trimmed;
  try {
    const parsed = new URL(trimmed);
    const isLocal =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1" ||
      parsed.hostname === "[::1]";
    if (!isLocal && parsed.protocol === "http:") {
      parsed.protocol = "https:";
      return parsed.toString().replace(/\/+$/, "");
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export function getAppOrigin(): string {
  return ensureHttpsInProduction(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  );
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: unknown
): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
      requestId: crypto.randomUUID(),
    },
    { status }
  );
}

/**
 * Validates Origin header on cookie-authenticated mutating requests.
 * Requests carrying an explicit Authorization Bearer token (e.g. Android)
 * are exempt from browser cookie CSRF checks.
 */
export function verifyCsrfOrigin(req: NextRequest): boolean {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return true;
  }

  const origin = req.headers.get("origin");
  if (!origin) {
    // Allow non-browser CLI/tests with no Origin header only when Sec-Fetch-Site isn't cross-site
    const fetchSite = req.headers.get("sec-fetch-site");
    return !fetchSite || fetchSite === "same-origin" || fetchSite === "none";
  }

  const expected = new URL(getAppOrigin()).origin;
  try {
    const reqOrigin = new URL(origin).origin;
    const hostOrigin = new URL(req.url).origin;
    const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const forwardedHost =
      req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      req.headers.get("host")?.trim();
    const forwardedOrigin =
      forwardedProto && forwardedHost
        ? `${forwardedProto}://${forwardedHost}`
        : null;
    return (
      reqOrigin === expected ||
      reqOrigin === hostOrigin ||
      (forwardedOrigin !== null && reqOrigin === forwardedOrigin)
    );
  } catch {
    return false;
  }
}

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/dashboard";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/dashboard";
  }
  return raw.slice(0, 200);
}

const allowedPresetKeys = new Set<string>(AVATAR_PRESETS.map((p) => p.key));

export function isValidAvatarValue(val: string | null): boolean {
  if (val === null || val === "") return true;
  if (allowedPresetKeys.has(val)) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === "https:" && val.length <= 512;
  } catch {
    return false;
  }
}

/**
 * Strict profile update schema:
 * Rejects unknown keys such as role, uid, userId, email, totalWins, highestScore, or accountStatus.
 */
export const updateProfileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, "Display name must be at least 2 characters.")
      .max(40, "Display name must be 40 characters or fewer.")
      .refine((v) => !/[<>]/.test(v), "Display name cannot contain < or >.")
      .optional(),
    avatarUrl: z
      .string()
      .trim()
      .max(512, "Avatar URL is too long.")
      .nullable()
      .refine((v) => isValidAvatarValue(v), "Avatar must be an HTTPS image URL or built-in preset.")
      .optional(),
    privacy: z
      .object({
        showOnlineStatus: z.boolean().optional(),
        showMatchStats: z.boolean().optional(),
        allowFriendRequests: z.boolean().optional(),
        allowRoomInvites: z.boolean().optional(),
      })
      .strict()
      .optional(),
    notifications: z
      .object({
        friendRequests: z.boolean().optional(),
        gameInvites: z.boolean().optional(),
        system: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
