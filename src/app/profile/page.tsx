"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Award,
  Calendar,
  Check,
  Copy,
  Edit3,
  Equal,
  Lock,
  LogIn,
  LogOut,
  Settings,
  TrendingDown,
  Trophy,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/components/auth/auth-provider";
import { AVATAR_PRESETS, type OwnProfile } from "@/lib/auth-types";
import { cn } from "@/lib/cn";

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function ProfilePage() {
  const { notify } = useToast();
  const { loading, profile, setProfile, logout } = useAuth();

  const [copied, setCopied] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftAvatar, setDraftAvatar] = useState<string>("");
  const [formError, setFormError] = useState("");

  const openEdit = () => {
    if (!profile) return;
    setDraftName(profile.displayName);
    setDraftAvatar(profile.avatarUrl ?? "");
    setFormError("");
    setEditOpen(true);
  };

  const handleCopyUid = async () => {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.uid);
      setCopied(true);
      notify({
        title: `Copied UID #${profile.uid}`,
        description: "Share your 6-digit UID so friends can find you.",
        tone: "success",
      });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify({
        title: "Copy failed",
        description: `Your UID is ${profile.uid}`,
        tone: "warning",
      });
    }
  };

  const handleSave = async () => {
    const cleanName = draftName.trim();
    if (cleanName.length < 2) {
      setFormError("Display name must be at least 2 characters.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      const res = await fetch("/api/v1/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          displayName: cleanName,
          avatarUrl: draftAvatar.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        profile?: OwnProfile;
        error?: { message?: string };
      };
      if (!res.ok || !json.profile) {
        setFormError(json.error?.message || "Could not save profile changes.");
        return;
      }
      setProfile(json.profile);
      setEditOpen(false);
      notify({
        title: "Profile saved",
        description: "Your public display name and picture are updated.",
        tone: "success",
      });
    } catch {
      setFormError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-5">
          <div className="h-32 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-[14px] bg-[var(--surface-subtle)]" />
            ))}
          </div>
        </div>
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell maxWidthClass="max-w-3xl">
        <PageHeader
          eyebrow="Player Profile"
          title="Sign in required"
          description="Sign in with Google to view your unique 6-digit UID, stats, and account settings."
        />
        <Card>
          <EmptyState
            icon={<LogIn className="h-5 w-5" aria-hidden="true" />}
            title="You are not signed in"
            description="Online profiles, stats, and UIDs are linked to your Google account in the M-Word database."
            action={
              <Link
                href="/login?next=/profile"
                className={buttonClassName({ variant: "primary", size: "md" })}
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Continue with Google
              </Link>
            }
          />
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Player Profile"
        title="Your Profile"
        description="Public identity and match record. Your email address is never shown publicly."
        actions={
          <>
            <Button
              variant="outline"
              size="md"
              leftIcon={<Edit3 className="h-4 w-4" aria-hidden="true" />}
              onClick={openEdit}
            >
              Edit Profile
            </Button>
            <Link
              href="/settings"
              className={buttonClassName({ variant: "ghost", size: "md" })}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              Settings
            </Link>
          </>
        }
      />

      {/* Profile identity card */}
      <Card className="mb-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar
              name={profile.displayName}
              avatarUrl={profile.avatarUrl}
              size="xl"
              status={profile.presenceStatus}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-2xl font-extrabold text-[var(--text)]">
                  {profile.displayName}
                </h2>
                <Badge variant={profile.presenceStatus === "online" ? "green" : "neutral"}>
                  {profile.presenceStatus === "online" ? "Online" : "Offline"}
                </Badge>
                <Badge variant={profile.accountStatus === "active" ? "blue" : "red"}>
                  {profile.accountStatus}
                </Badge>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-body)]">
                  <Lock className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
                  @{profile.username}
                </span>

                <button
                  type="button"
                  onClick={handleCopyUid}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 font-heading text-sm font-extrabold tracking-[0.12em] tabular-nums text-[var(--text)] transition-colors hover:border-[var(--primary)]/50 hover:bg-[var(--primary-soft)]/50"
                  aria-label={`Copy UID ${profile.uid}`}
                >
                  <span className="text-[11px] font-bold tracking-normal text-[var(--text-muted)] uppercase">
                    UID
                  </span>
                  {profile.uid}
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </button>

                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Joined {formatDate(profile.createdAt)}
                </span>
              </div>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void logout()}
          >
            Log out
          </Button>
        </div>
      </Card>

      {/* Complete Phase 2 Stats */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        {[
          {
            label: "Total Matches",
            value: String(profile.stats.totalMatches),
            Icon: Trophy,
            tone: "text-[var(--primary)] bg-[var(--primary-soft)]",
          },
          {
            label: "Wins",
            value: String(profile.stats.totalWins),
            Icon: Award,
            tone: "text-[var(--success)] bg-[var(--success-soft)]",
          },
          {
            label: "Losses",
            value: String(profile.stats.totalLosses),
            Icon: TrendingDown,
            tone: "text-[var(--danger)] bg-[var(--danger-soft)]",
          },
          {
            label: "Draws",
            value: String(profile.stats.totalDraws),
            Icon: Equal,
            tone: "text-[var(--text-body)] bg-[var(--surface-subtle)]",
          },
          {
            label: "Highest Score",
            value: String(profile.stats.highestScore),
            Icon: Zap,
            tone: "text-[#B57B05] dark:text-[var(--accent)] bg-[var(--accent-soft)]",
          },
        ].map(({ label, value, Icon, tone }) => (
          <Card key={label} padding="sm" className="rounded-[14px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                {label}
              </span>
              <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${tone}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 font-heading text-2xl font-extrabold tabular-nums text-[var(--text)]">
              {value}
            </p>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Match History</CardTitle>
            <CardDescription>Online matches will be recorded here starting in Phase 4.</CardDescription>
          </div>
        </CardHeader>
        <EmptyState
          icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
          title="No online matches recorded yet"
          description="Your stats and completed match records are tracked server-side in MySQL and cannot be altered by clients."
          action={
            <Link
              href="/match/practice?mode=bot"
              className={buttonClassName({ variant: "secondary", size: "sm" })}
            >
              Play a practice round
            </Link>
          }
        />
      </Card>

      {/* Edit Display Name & Avatar Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit profile"
        description="Update your public display name and avatar style."
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void handleSave()}>
              Save changes
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <Input
            label="Public display name (Account name)"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            maxLength={40}
            placeholder="Your public name"
            autoFocus
          />

          <Input
            label="Username (locked)"
            value={`@${profile.username}`}
            disabled
            leftSlot={<Lock className="h-4 w-4" aria-hidden="true" />}
            helperText="Only a Super Admin can change usernames."
          />

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[var(--text)]">
              Profile picture preset
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {AVATAR_PRESETS.map((preset) => {
                const active = draftAvatar === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => setDraftAvatar(preset.key)}
                    aria-pressed={active}
                    className={cn(
                      "flex cursor-pointer flex-col items-center gap-1.5 rounded-[12px] border p-2 text-[11px] font-semibold transition-colors",
                      active
                        ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                        : "border-[var(--border)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    <span
                      className="h-8 w-8 rounded-full"
                      style={{ backgroundColor: preset.bg }}
                      aria-hidden="true"
                    />
                    <span className="text-[var(--text-body)]">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <Input
            label="Or custom HTTPS image URL"
            value={draftAvatar.startsWith("preset:") ? "" : draftAvatar}
            onChange={(e) => setDraftAvatar(e.target.value)}
            placeholder="https://..."
            helperText="Leave empty or pick a preset above to use initials."
            error={formError}
          />
        </div>
      </Modal>
    </AppShell>
  );
}
