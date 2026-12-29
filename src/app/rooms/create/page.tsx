"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Globe2,
  KeyRound,
  Lock,
  Mail,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { HistoryModeField } from "@/components/game/history-mode-field";
import {
  ROOM_CAPACITY_MAX,
  ROOM_CAPACITY_MIN,
  WORD_TARGET_MAX,
  WORD_TARGET_MIN,
  WORD_TARGET_PRESETS,
  type RoomAccessMode,
  type RoomSnapshot,
} from "@/lib/room-types";
import { cn } from "@/lib/cn";

export default function CreateRoomPage() {
  const router = useRouter();
  const { notify } = useToast();

  const [roomName, setRoomName] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [accessMode, setAccessMode] = useState<RoomAccessMode>("open");
  const [password, setPassword] = useState("");
  const [wordTarget, setWordTarget] = useState<number>(50);
  const [useCustomTarget, setUseCustomTarget] = useState(false);
  const [customTarget, setCustomTarget] = useState("75");
  const [timer, setTimer] = useState<0 | 15 | 20 | 30>(20);
  const [minLen, setMinLen] = useState<number>(3);
  const [lives, setLives] = useState<number>(3);
  const [showHistory, setShowHistory] = useState<boolean>(true);
  const [maxPlayers, setMaxPlayers] = useState<number>(4);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const effectiveTarget = useCustomTarget ? Number(customTarget) : wordTarget;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    if (
      !Number.isInteger(effectiveTarget) ||
      effectiveTarget < WORD_TARGET_MIN ||
      effectiveTarget > WORD_TARGET_MAX
    ) {
      setError(`Word target must be a whole number between ${WORD_TARGET_MIN} and ${WORD_TARGET_MAX}.`);
      return;
    }

    if (accessMode === "password" && password.trim().length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }

    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        visibility,
        accessMode,
        wordTarget: effectiveTarget,
        turnTimerSeconds: timer,
        minWordLength: minLen,
        livesPerPlayer: lives,
        showHistory,
        maxPlayers,
      };
      if (roomName.trim().length >= 2) payload.name = roomName.trim();
      if (accessMode === "password") payload.password = password;

      const res = await fetch("/api/v1/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        room?: RoomSnapshot;
        error?: { message?: string };
      };
      if (!res.ok || !json.room) {
        setError(json.error?.message || "Could not create room.");
        notify({
          title: "Room creation failed",
          description: json.error?.message || "Please check your settings.",
          tone: "danger",
        });
        return;
      }
      router.push(`/rooms/${json.room.code}`);
    } catch {
      setError("Network error while creating room.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppShell maxWidthClass="max-w-3xl">
      <div className="mb-4">
        <Link
          href="/rooms/join"
          className={buttonClassName({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Rooms
        </Link>
      </div>

      <PageHeader
        eyebrow="Multiplayer"
        title="Create a Room"
        description="Configure visibility, capacity, word target, timer, and access rules before inviting players."
      />

      <form onSubmit={(e) => void handleSubmit(e)}>
        <Card className="space-y-6">
          <Input
            label="Room name (optional)"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            maxLength={40}
            placeholder="Leave empty for default name"
          />

          {/* Visibility */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[var(--text)]">
              Visibility
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {[
                {
                  value: "private" as const,
                  title: "Private room",
                  desc: "Hidden from public browser; share code or invite.",
                  Icon: Lock,
                },
                {
                  value: "public" as const,
                  title: "Public room",
                  desc: "Listed in the Join Room browser & Quick Match.",
                  Icon: Globe2,
                },
              ].map(({ value, title, desc, Icon }) => {
                const active = visibility === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setVisibility(value)}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-[12px] border p-3.5 text-left transition-colors",
                      active
                        ? "border-[var(--primary)] bg-[var(--primary-soft)]/70"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]",
                        active
                          ? "bg-[var(--primary)] text-[var(--primary-ink)]"
                          : "bg-[var(--surface-subtle)] text-[var(--text-body)]"
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-bold text-[var(--text)]">
                        {title}
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                        {desc}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Access control */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[var(--text)]">
              Access control
            </legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { value: "open" as const, label: "Open", Icon: Globe2 },
                { value: "invite_only" as const, label: "Invite-only", Icon: Mail },
                { value: "password" as const, label: "Password", Icon: KeyRound },
              ].map(({ value, label, Icon }) => {
                const active = accessMode === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAccessMode(value)}
                    className={cn(
                      "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[12px] border px-3 py-2.5 text-sm font-semibold transition-colors",
                      active
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
            {accessMode === "password" && (
              <div className="pt-2">
                <Input
                  label="Room password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={32}
                  placeholder="At least 4 characters"
                  helperText="Stored securely as a salted scrypt hash."
                />
              </div>
            )}
          </fieldset>

          {/* Word Target */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[var(--text)]">
              Word target
            </legend>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {WORD_TARGET_PRESETS.map((n) => {
                const active = !useCustomTarget && wordTarget === n;
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setUseCustomTarget(false);
                      setWordTarget(n);
                    }}
                    className={cn(
                      "cursor-pointer rounded-[12px] border px-3 py-2.5 text-sm font-semibold tabular-nums transition-colors",
                      active
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    {n}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={useCustomTarget}
                onClick={() => setUseCustomTarget(true)}
                className={cn(
                  "cursor-pointer rounded-[12px] border px-3 py-2.5 text-sm font-semibold transition-colors",
                  useCustomTarget
                    ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]"
                )}
              >
                Custom
              </button>
            </div>
            {useCustomTarget && (
              <div className="pt-2 sm:max-w-xs">
                <Input
                  label={`Custom word target (${WORD_TARGET_MIN}–${WORD_TARGET_MAX})`}
                  type="number"
                  min={WORD_TARGET_MIN}
                  max={WORD_TARGET_MAX}
                  value={customTarget}
                  onChange={(e) => setCustomTarget(e.target.value)}
                />
              </div>
            )}
          </fieldset>

          {/* Turn timer */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[var(--text)]">
              Turn timer
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([15, 20, 30, 0] as const).map((sec) => {
                const active = timer === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTimer(sec)}
                    className={cn(
                      "cursor-pointer rounded-[12px] border px-3 py-2.5 text-sm font-semibold transition-colors",
                      active
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    {sec === 0 ? "Off" : `${sec} seconds`}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Capacity & Min Word Length & Lives */}
          <div className="grid gap-6 sm:grid-cols-2">
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-[var(--text)]">
                Room capacity (min 2 players)
              </legend>
              <div className="grid grid-cols-4 gap-2">
                {[2, 4, 6, 8].map((n) => {
                  const active = maxPlayers === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMaxPlayers(n)}
                      className={cn(
                        "cursor-pointer rounded-[12px] border px-3 py-2.5 text-sm font-semibold tabular-nums transition-colors",
                        active
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]"
                      )}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Supports {ROOM_CAPACITY_MIN}–{ROOM_CAPACITY_MAX} players per room.
              </p>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-[var(--text)]">
                Minimum word length
              </legend>
              <div className="grid grid-cols-4 gap-2">
                {[2, 3, 4, 5].map((n) => {
                  const active = minLen === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMinLen(n)}
                      className={cn(
                        "cursor-pointer rounded-[12px] border px-3 py-2.5 text-sm font-semibold tabular-nums transition-colors",
                        active
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]"
                      )}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[var(--text)]">
              Lives per player
            </legend>
            <div className="grid grid-cols-3 gap-2 sm:max-w-md">
              {[1, 3, 5].map((n) => {
                const active = lives === n;
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLives(n)}
                    className={cn(
                      "cursor-pointer rounded-[12px] border px-3 py-2.5 text-sm font-semibold transition-colors",
                      active
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    {n === 1 ? "1 life" : `${n} hearts`}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <HistoryModeField value={showHistory} onChange={setShowHistory} />

          {error && (
            <p
              role="alert"
              className="rounded-[12px] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--danger)]"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="blue">{effectiveTarget || "—"} words</Badge>
              <Badge variant="neutral">
                {timer === 0 ? "Timer off" : `${timer}s turns`}
              </Badge>
              <Badge variant="yellow">Max {maxPlayers}</Badge>
              <Badge variant={showHistory ? "green" : "outline"}>
                {showHistory ? "Show history" : "Hide history"}
              </Badge>
            </div>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={creating}
              rightIcon={<ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />}
            >
              Create Room Lobby
            </Button>
          </div>
        </Card>
      </form>
    </AppShell>
  );
}
