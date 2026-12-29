"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Info,
  Lock,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Card } from "@/components/ui/card";
import { buttonClassName } from "@/components/ui/button";
import { useAuth } from "@/components/auth/auth-provider";

function GoogleGlyph() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09a6.97 6.97 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

const ERROR_MESSAGES: Record<string, { title: string; detail: string; isInfo?: boolean }> = {
  google_not_configured: {
    title: "Google sign-in credentials not added yet",
    detail:
      "Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local and restart the server to activate Google OAuth.",
    isInfo: true,
  },
  access_denied: {
    title: "Sign-in was cancelled",
    detail: "You cancelled Google sign-in. Try again whenever you're ready.",
  },
  state_expired: {
    title: "Sign-in session expired",
    detail: "Please start Google sign-in again to complete authentication safely.",
  },
  invalid_callback: {
    title: "Invalid sign-in response",
    detail: "Missing OAuth parameters. Please try signing in again.",
  },
  email_not_verified: {
    title: "Google email not verified",
    detail: "Please use a Google account with a verified email address.",
  },
  account_disabled: {
    title: "Account unavailable",
    detail: "This account is currently suspended or disabled.",
  },
  oauth_init_failed: {
    title: "Could not start Google sign-in",
    detail: "Please verify the database connection and try again.",
  },
  oauth_failed: {
    title: "Sign-in failed",
    detail: "Something went wrong verifying your Google account. Please try again.",
  },
};

function LoginContent() {
  const search = useSearchParams();
  const { googleConfigured, authenticated, profile } = useAuth();
  const errorKey = search.get("error") ?? "";
  const nextParam = search.get("next") ?? "/dashboard";
  const errorInfo = errorKey ? ERROR_MESSAGES[errorKey] ?? ERROR_MESSAGES.oauth_failed : null;
  const googleStartHref = `/api/v1/auth/google/start?next=${encodeURIComponent(nextParam)}`;

  return (
    <Card padding="lg" className="w-full max-w-md">
      <div className="mb-6 flex flex-col items-center text-center">
        <BrandLogo size="lg" showTagline />
        <h1 className="mt-6 font-heading text-2xl font-extrabold tracking-[-0.025em] text-[var(--text)]">
          Sign in to M-Word
        </h1>
        <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-[var(--text-muted)]">
          Online gameplay requires a Google account so your unique UID, stats, and
          match history stay protected.
        </p>
      </div>

      {authenticated && profile ? (
        <div className="mb-5 rounded-[12px] border border-[var(--success)]/35 bg-[var(--success-soft)] p-3.5 text-center text-sm text-[var(--success)]">
          <p className="font-bold">Signed in as {profile.displayName}</p>
          <p className="mt-0.5 text-xs opacity-90">UID #{profile.uid}</p>
          <Link
            href="/profile"
            className={buttonClassName({
              variant: "success",
              size: "sm",
              className: "mt-3",
            })}
          >
            Open Profile
          </Link>
        </div>
      ) : null}

      {errorInfo && (
        <div
          role={errorInfo.isInfo ? "status" : "alert"}
          className={
            errorInfo.isInfo
              ? "mb-5 flex items-start gap-2.5 rounded-[12px] border border-[var(--primary)]/30 bg-[var(--primary-soft)]/70 p-3.5 text-xs text-[var(--text-body)]"
              : "mb-5 flex items-start gap-2.5 rounded-[12px] border border-[var(--danger)]/35 bg-[var(--danger-soft)] p-3.5 text-xs text-[var(--danger)]"
          }
        >
          {errorInfo.isInfo ? (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <div>
            <p className="font-bold text-[var(--text)]">{errorInfo.title}</p>
            <p className="mt-0.5 leading-relaxed">{errorInfo.detail}</p>
          </div>
        </div>
      )}

      {!googleConfigured && !errorInfo && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-[12px] border border-[var(--accent)]/50 bg-[var(--accent-soft)]/70 p-3.5 text-xs text-[var(--text-body)]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-strong)]" aria-hidden="true" />
          <div>
            <p className="font-bold text-[var(--text)]">Google sign-in unavailable right now</p>
            <p className="mt-0.5 leading-relaxed opacity-90">
              You can jump straight into Offline Multiplayer or Play With Bot without signing in.
            </p>
          </div>
        </div>
      )}

      <a
        href={googleStartHref}
        className={buttonClassName({
          variant: "outline",
          size: "lg",
          fullWidth: true,
          className: "h-12.5 border-[var(--border-strong)] font-semibold",
        })}
      >
        <GoogleGlyph />
        Continue with Google
      </a>

      <div className="my-5 flex items-center gap-3 text-xs font-medium text-[var(--text-muted)]">
        <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
        <span>or play without signing in</span>
        <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
      </div>

      <Link
        href="/offline"
        className={buttonClassName({
          variant: "secondary",
          size: "lg",
          fullWidth: true,
        })}
      >
        <WifiOff className="h-4.5 w-4.5" aria-hidden="true" />
        Play Offline Without Signing In
      </Link>

      <div className="mt-6 space-y-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)]/70 p-3.5 text-xs text-[var(--text-body)]">
        <p className="flex items-start gap-2">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
            aria-hidden="true"
          />
          <span>
            Only your public display name and profile picture are shown to other
            players — never your email address.
          </span>
        </p>
        <p className="flex items-start gap-2">
          <Lock
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
            aria-hidden="true"
          />
          <span>
            Protected with OAuth 2.0 PKCE and SHA-256 hashed HTTP-only sessions
            stored in MySQL.
          </span>
        </p>
      </div>

      <p className="mt-5 text-center text-xs leading-relaxed text-[var(--text-muted)]">
        By continuing, you agree to our{" "}
        <Link
          href="/terms"
          className="font-semibold text-[var(--text)] underline underline-offset-2 hover:text-[var(--primary)]"
        >
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link
          href="/privacy"
          className="font-semibold text-[var(--text)] underline underline-offset-2 hover:text-[var(--primary)]"
        >
          Privacy Policy
        </Link>
        .
      </p>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] bg-tile-grid">
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="rounded-[10px]">
          <BrandLogo size="sm" />
        </Link>
        <Link
          href="/"
          className={buttonClassName({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back home
        </Link>
      </header>

      <main
        id="main-content"
        className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6"
      >
        <Suspense
          fallback={
            <div className="h-96 w-full max-w-md animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
          }
        >
          <LoginContent />
        </Suspense>
      </main>
    </div>
  );
}
