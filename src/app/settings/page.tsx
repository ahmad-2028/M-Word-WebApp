"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, CheckCircle2, Copy, Download, Lock, LogIn, LogOut, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button, buttonClassName } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Avatar } from "@/components/ui/avatar";
import { ThemeSegmentedControl } from "@/components/ui/theme-controls";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/components/auth/auth-provider";
import { AVATAR_PRESETS, type OwnProfile } from "@/lib/auth-types";
import { getCachedDictionary } from "@/lib/offline-db";
import { loadOfflineDictionaryWithIndex } from "@/lib/dictionary-client";
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
  type UserPreferences,
} from "@/lib/preferences";
import { cn } from "@/lib/cn";

const noopSubscribe = () => () => {};

export default function SettingsPage() {
  const { notify } = useToast();
  const { profile, setProfile, logout } = useAuth();
  const isClient = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
  const [prefsOverride, setPrefsOverride] = useState<UserPreferences | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [dictReady, setDictReady] = useState(false);
  const [dictCount, setDictCount] = useState(0);
  const [dictBusy, setDictBusy] = useState(false);

  const prefs = prefsOverride ?? (isClient ? loadPreferences() : DEFAULT_PREFERENCES);
  const currentName = displayNameDraft ?? profile?.displayName ?? "";
  const currentAvatar = avatarDraft ?? profile?.avatarUrl ?? "";

  useEffect(() => {
    let active = true;
    getCachedDictionary().then((cached) => {
      if (!active) return;
      if (cached && cached.wordCount > 1000) {
        setDictReady(true);
        setDictCount(cached.wordCount);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = prefs.reducedMotion
      ? "true"
      : "false";
  }, [prefs.reducedMotion]);

  const updatePref = <K extends keyof UserPreferences>(
    key: K,
    value: UserPreferences[K]
  ) => {
    const next = { ...prefs, [key]: value };
    setPrefsOverride(next);
    savePreferences(next);
  };

  const patchProfile = async (payload: Record<string, unknown>, successTitle: string) => {
    setSavingAccount(true);
    try {
      const res = await fetch("/api/v1/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        profile?: OwnProfile;
        error?: { message?: string };
      };
      if (!res.ok || !json.profile) {
        notify({
          title: "Could not save setting",
          description: json.error?.message || "Please try again.",
          tone: "danger",
        });
        return;
      }
      setProfile(json.profile);
      setDisplayNameDraft(null);
      setAvatarDraft(null);
      notify({ title: successTitle, tone: "success" });
    } catch {
      notify({ title: "Network error", tone: "danger" });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleCopyUid = async () => {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.uid);
      setCopied(true);
      notify({ title: `Copied UID #${profile.uid}`, tone: "success" });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify({ title: `UID: ${profile.uid}`, tone: "warning" });
    }
  };

  const handleDictionaryDownload = async () => {
    setDictBusy(true);
    try {
      const { dictionary } = await loadOfflineDictionaryWithIndex();
      setDictReady(true);
      setDictCount(dictionary.size);
      notify({
        title: "Offline dictionary ready",
        description: `${dictionary.size.toLocaleString()} English words cached locally with SHA-256 verification.`,
        tone: "success",
      });
    } catch {
      notify({
        title: "Could not download dictionary",
        description: "Check your connection once to cache the word list for offline play.",
        tone: "danger",
      });
    } finally {
      setDictBusy(false);
    }
  };

  const handleResetLocal = () => {
    setPrefsOverride(DEFAULT_PREFERENCES);
    savePreferences(DEFAULT_PREFERENCES);
    setResetOpen(false);
    notify({ title: "Local preferences reset", tone: "success" });
  };

  return (
    <AppShell maxWidthClass="max-w-3xl">
      <PageHeader
        eyebrow="Preferences"
        title="Settings"
        description="Manage your account, privacy, theme, gameplay feedback, and offline storage."
      />

      <div className="space-y-5">
        {/* Account & Privacy */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Account &amp; Identity</CardTitle>
              <CardDescription>
                Update your public display name, profile picture, and view your unique UID.
              </CardDescription>
            </div>
            {profile ? (
              <Badge variant="green">Signed in</Badge>
            ) : (
              <Badge variant="neutral">Guest</Badge>
            )}
          </CardHeader>

          {!profile ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)]/60 p-4">
              <p className="text-sm text-[var(--text-body)]">
                Sign in with Google to manage your display name, avatar, UID, and privacy settings.
              </p>
              <Link
                href="/login?next=/settings"
                className={buttonClassName({ variant: "primary", size: "sm" })}
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Sign in
              </Link>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Avatar + UID */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-4">
                <div className="flex items-center gap-3.5">
                  <Avatar
                    name={profile.displayName}
                    avatarUrl={currentAvatar || profile.avatarUrl}
                    size="lg"
                    status={profile.presenceStatus}
                  />
                  <div>
                    <p className="text-sm font-bold text-[var(--text)]">
                      {profile.displayName}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopyUid()}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-heading text-xs font-extrabold tracking-[0.1em] tabular-nums text-[var(--text)] hover:border-[var(--primary)]/50"
                    >
                      UID {profile.uid}
                      {copied ? (
                        <Check className="h-3 w-3 text-[var(--success)]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
                      )}
                    </button>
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

              <div className="space-y-3">
                <Input
                  label="Public display name (Account name)"
                  value={currentName}
                  onChange={(e) => setDisplayNameDraft(e.target.value)}
                  maxLength={40}
                />

                <Input
                  label="Username (locked)"
                  value={`@${profile.username}`}
                  disabled
                  leftSlot={<Lock className="h-4 w-4" aria-hidden="true" />}
                  helperText="Only a Super Admin can change usernames."
                />

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    Avatar color preset
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {AVATAR_PRESETS.map((preset) => {
                      const active = currentAvatar === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => setAvatarDraft(preset.key)}
                          aria-label={`Select ${preset.label} avatar`}
                          aria-pressed={active}
                          className={cn(
                            "h-8 w-8 cursor-pointer rounded-full border-2 transition-transform",
                            active
                              ? "scale-110 border-[var(--text)]"
                              : "border-transparent hover:scale-105"
                          )}
                          style={{ backgroundColor: preset.bg }}
                        />
                      );
                    })}
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  loading={savingAccount}
                  onClick={() =>
                    void patchProfile(
                      {
                        displayName: currentName.trim(),
                        avatarUrl: currentAvatar.trim() || null,
                      },
                      "Account profile updated"
                    )
                  }
                >
                  Save account changes
                </Button>
              </div>

              {/* Privacy toggles */}
              <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] pt-4">
                <p className="pb-2 text-xs font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  Privacy
                </p>
                <div className="py-3">
                  <Switch
                    label="Show online status"
                    description="Let other players see when you are online."
                    checked={profile.privacy.showOnlineStatus}
                    disabled={savingAccount}
                    onChange={(v) =>
                      void patchProfile(
                        { privacy: { showOnlineStatus: v } },
                        "Privacy preference updated"
                      )
                    }
                  />
                </div>
                <div className="py-3">
                  <Switch
                    label="Show match stats publicly"
                    description="Display total matches, wins, and highest score on your public UID lookup."
                    checked={profile.privacy.showMatchStats}
                    disabled={savingAccount}
                    onChange={(v) =>
                      void patchProfile(
                        { privacy: { showMatchStats: v } },
                        "Privacy preference updated"
                      )
                    }
                  />
                </div>
                <div className="py-3">
                  <Switch
                    label="Allow friend requests"
                    description="Players with your 6-digit UID can send friend requests."
                    checked={profile.privacy.allowFriendRequests}
                    disabled={savingAccount}
                    onChange={(v) =>
                      void patchProfile(
                        { privacy: { allowFriendRequests: v } },
                        "Privacy preference updated"
                      )
                    }
                  />
                </div>
                <div className="py-3 last:pb-0">
                  <Switch
                    label="Allow room invites"
                    description="Receive invites when friends start a multiplayer lobby."
                    checked={profile.privacy.allowRoomInvites}
                    disabled={savingAccount}
                    onChange={(v) =>
                      void patchProfile(
                        { privacy: { allowRoomInvites: v } },
                        "Privacy preference updated"
                      )
                    }
                  />
                </div>
              </div>

              {/* Notification preferences */}
              <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] pt-4">
                <p className="pb-2 text-xs font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  Notifications
                </p>
                <div className="py-3">
                  <Switch
                    label="Friend request alerts"
                    description="Get notified for new requests and accepted friendships."
                    checked={profile.notifications.friendRequests}
                    disabled={savingAccount}
                    onChange={(v) =>
                      void patchProfile(
                        { notifications: { friendRequests: v } },
                        "Notification preference updated"
                      )
                    }
                  />
                </div>
                <div className="py-3">
                  <Switch
                    label="Game invitation alerts"
                    description="Get notified when friends invite you or respond to your invite."
                    checked={profile.notifications.gameInvites}
                    disabled={savingAccount}
                    onChange={(v) =>
                      void patchProfile(
                        { notifications: { gameInvites: v } },
                        "Notification preference updated"
                      )
                    }
                  />
                </div>
                <div className="py-3 last:pb-0">
                  <Switch
                    label="System notifications"
                    description="Receive important updates about M-Word and your account."
                    checked={profile.notifications.system}
                    disabled={savingAccount}
                    onChange={(v) =>
                      void patchProfile(
                        { notifications: { system: v } },
                        "Notification preference updated"
                      )
                    }
                  />
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Theme selector */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>
                Follow your device setting or pin Light or Dark mode.
              </CardDescription>
            </div>
          </CardHeader>
          <ThemeSegmentedControl />
        </Card>

        {/* Gameplay & Accessibility */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Gameplay &amp; Accessibility</CardTitle>
              <CardDescription>
                Saved locally on this browser.
              </CardDescription>
            </div>
          </CardHeader>
          <div className="divide-y divide-[var(--border)]">
            <div className="py-3.5 first:pt-0">
              <Switch
                label="Sound effects"
                description="Play soft chimes for valid words, wrong attempts, and turn warnings."
                checked={prefs.soundEffects}
                onChange={(v) => updatePref("soundEffects", v)}
              />
            </div>
            <div className="py-3.5">
              <Switch
                label="Haptic feedback"
                description="Subtle vibration on supported mobile devices."
                checked={prefs.haptics}
                onChange={(v) => updatePref("haptics", v)}
              />
            </div>
            <div className="py-3.5">
              <Switch
                label="Reduce motion"
                description="Minimize tile swaps, shake alerts, and UI transitions."
                checked={prefs.reducedMotion}
                onChange={(v) => updatePref("reducedMotion", v)}
              />
            </div>
            <div className="py-3.5">
              <Switch
                label="Show keyboard hints"
                description="Display shortcut labels like Enter to submit during matches."
                checked={prefs.showKeyboardHints}
                onChange={(v) => updatePref("showKeyboardHints", v)}
              />
            </div>
            <div className="py-3.5 last:pb-0">
              <Switch
                label="Auto-focus word input"
                description="Keep the typing cursor ready whenever your turn starts."
                checked={prefs.autoFocusInput}
                onChange={(v) => updatePref("autoFocusInput", v)}
              />
            </div>
          </div>
        </Card>

        {/* Offline Dictionary */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Offline Dictionary</CardTitle>
              <CardDescription>
                Download the English word list once to play completely without internet.
              </CardDescription>
            </div>
            {dictReady ? (
              <Badge variant="green">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Cached
              </Badge>
            ) : (
              <Badge variant="neutral">Not downloaded</Badge>
            )}
          </CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)]/60 px-4 py-3.5">
            <div>
              <p className="text-sm font-semibold text-[var(--text)]">
                English Word Pack (en-v1.0.0)
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                {dictReady
                  ? `${dictCount.toLocaleString()} words verified & stored in IndexedDB.`
                  : "274,134 words (2.68 MB) with SHA-256 integrity verification."}
              </p>
            </div>
            <Button
              variant={dictReady ? "outline" : "secondary"}
              size="sm"
              loading={dictBusy}
              leftIcon={
                dictReady ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )
              }
              onClick={() => void handleDictionaryDownload()}
            >
              {dictReady ? "Ready Offline" : "Download"}
            </Button>
          </div>
        </Card>

        {/* Local reset */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Local Data</CardTitle>
              <CardDescription>
                Reset gameplay and accessibility preferences stored in this browser.
              </CardDescription>
            </div>
          </CardHeader>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Trash2 className="h-4 w-4 text-[var(--danger)]" aria-hidden="true" />}
            onClick={() => setResetOpen(true)}
            className="text-[var(--danger)] hover:border-[var(--danger)]/40"
          >
            Reset local preferences
          </Button>
        </Card>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset local preferences?"
        description="Your sound, haptics, and accessibility switches will return to their defaults."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetOpen(false)} autoFocus>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleResetLocal}>
              Reset
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-body)]">
          This only affects local browser settings. Your account and theme choice can
          be updated anytime.
        </p>
      </Modal>
    </AppShell>
  );
}
