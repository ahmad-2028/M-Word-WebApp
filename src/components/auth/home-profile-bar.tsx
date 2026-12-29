"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { buttonClassName } from "@/components/ui/button";
import { useAuth } from "@/components/auth/auth-provider";

export function HomeProfileBar() {
  const { profile } = useAuth();

  if (profile) {
    return (
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar
            name={profile.displayName}
            avatarUrl={profile.avatarUrl}
            size="sm"
            status={profile.presenceStatus}
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--text)]">
              {profile.displayName}
            </p>
            <p className="text-xs font-medium tabular-nums text-[var(--text-muted)]">
              UID #{profile.uid} · {profile.stats.totalMatches} matches · {profile.stats.totalWins} wins
            </p>
          </div>
        </div>
        <Link
          href="/profile"
          className={buttonClassName({
            variant: "ghost",
            size: "sm",
            className: "shrink-0",
          })}
        >
          Profile
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name="Guest Player" size="sm" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--text)]">Playing as Guest</p>
          <p className="text-xs text-[var(--text-muted)]">
            Sign in with Google to save stats, friends, and online rooms.
          </p>
        </div>
      </div>
      <Link
        href="/login"
        className={buttonClassName({
          variant: "outline",
          size: "sm",
          className: "shrink-0",
        })}
      >
        Sign in
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}
