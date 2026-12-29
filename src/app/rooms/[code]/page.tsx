"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  EyeOff,
  KeyRound,
  LogOut,
  MessageSquareText,
  Play,
  Settings,
  Shield,
  Target,
  Trash2,
  UserPlus,
  UserX,
  Users,
  WifiOff,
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
import { HistoryModeField } from "@/components/game/history-mode-field";
import {
  WORD_TARGET_MAX,
  WORD_TARGET_MIN,
  WORD_TARGET_PRESETS,
  type RoomSnapshot,
} from "@/lib/room-types";
import type { FriendSummary } from "@/lib/social-types";
import { cn } from "@/lib/cn";

function RoomLobbyInner() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { notify } = useToast();
  const { profile } = useAuth();

  const code = (params?.code ?? "").toUpperCase();
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [needPassword, setNeedPassword] = useState(false);
  const [pwInput, setPwInput] = useState("");
  const [pwError, setPwError] = useState("");
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [countdownDisplay, setCountdownDisplay] = useState<number | null>(null);

  const [copied, setCopied] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);

  // Host settings modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftTarget, setDraftTarget] = useState(50);
  const [draftTimer, setDraftTimer] = useState<0 | 15 | 20 | 30>(20);
  const [draftCap, setDraftCap] = useState(4);
  const [draftShowHistory, setDraftShowHistory] = useState(true);

  // Invite friends modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [invitingId, setInvitingId] = useState<string | null>(null);

  const joinRoom = useCallback(
    async (password?: string) => {
      try {
        const res = await fetch(`/api/v1/rooms/${code}/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(password ? { password } : {}),
        });
        const json = (await res.json()) as {
          room?: RoomSnapshot;
          error?: { code?: string; message?: string };
        };
        if (!res.ok) {
          if (
            json.error?.code === "PASSWORD_REQUIRED" ||
            json.error?.code === "INVALID_PASSWORD"
          ) {
            setNeedPassword(true);
            setPwError(
              json.error.code === "INVALID_PASSWORD"
                ? json.error.message || "Incorrect password."
                : ""
            );
            return;
          }
          setRoomError(json.error?.message || "This room is unavailable.");
          return;
        }
        setNeedPassword(false);
        setRoomError(null);
        if (json.room) setRoom(json.room);
      } catch {
        setRoomError("Could not connect to room.");
      } finally {
        setLoading(false);
      }
    },
    [code]
  );

  // Auto-join on mount
  useEffect(() => {
    let active = true;
    fetch(`/api/v1/rooms/${code}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({}),
    })
      .then(async (res) => {
        const json = (await res.json()) as {
          room?: RoomSnapshot;
          error?: { code?: string; message?: string };
        };
        if (!active) return;
        if (!res.ok) {
          if (
            json.error?.code === "PASSWORD_REQUIRED" ||
            json.error?.code === "INVALID_PASSWORD"
          ) {
            setNeedPassword(true);
            setPwError("");
            return;
          }
          setRoomError(json.error?.message || "This room is unavailable.");
          return;
        }
        setNeedPassword(false);
        setRoomError(null);
        if (json.room) setRoom(json.room);
      })
      .catch(() => {
        if (active) setRoomError("Could not connect to room.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  // Real-time SSE sync across all players in the lobby
  const roomActive = Boolean(room && !needPassword && !roomError);
  useEffect(() => {
    if (!roomActive) return;

    const source = new EventSource(`/api/v1/rooms/${code}/stream`, {
      withCredentials: true,
    });

    source.addEventListener("room", (event) => {
      try {
        const snap = JSON.parse((event as MessageEvent).data) as RoomSnapshot;
        setRoom(snap);
        if (snap.status === "closed") {
          setRoomError("This room was closed by the host.");
        }
      } catch {
        // Ignore malformed event
      }
    });

    source.addEventListener("countdown", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as {
          countdownRemainingMs: number;
        };
        setCountdownDisplay(Math.max(1, Math.ceil(data.countdownRemainingMs / 1000)));
      } catch {
        // Ignore
      }
    });

    source.addEventListener("match_start", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { matchId: string };
        router.push(`/match/${data.matchId}?mode=online&room=${code}`);
      } catch {
        // Ignore
      }
    });

    source.addEventListener("closed", () => {
      setRoomError("This room has been closed.");
      source.close();
    });

    return () => source.close();
  }, [code, roomActive, router]);

  // Smooth local 1s visual tick during server countdown
  useEffect(() => {
    if (room?.status !== "starting" || !room.countdownEndsAt) return;
    const endMs = new Date(room.countdownEndsAt).getTime();
    const tick = () => {
      const left = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
      setCountdownDisplay(left);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [room?.status, room?.countdownEndsAt]);

  const handleToggleReady = async () => {
    if (!room || !profile) return;
    const me = room.players.find((p) => p.userId === profile.userId);
    setActionBusy(true);
    try {
      const res = await fetch(`/api/v1/rooms/${code}/ready`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ready: !(me?.isReady ?? false) }),
      });
      const json = (await res.json()) as {
        room?: RoomSnapshot;
        error?: { message?: string };
      };
      if (res.ok && json.room) {
        setRoom(json.room);
      } else {
        notify({
          title: "Could not update ready status",
          description: json.error?.message,
          tone: "danger",
        });
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleStart = async () => {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/v1/rooms/${code}/start`, {
        method: "POST",
        credentials: "same-origin",
      });
      const json = (await res.json()) as {
        room?: RoomSnapshot;
        error?: { message?: string };
      };
      if (!res.ok) {
        notify({
          title: "Cannot start match yet",
          description: json.error?.message || "Need at least 2 ready players.",
          tone: "warning",
        });
        return;
      }
      if (json.room) setRoom(json.room);
    } finally {
      setActionBusy(false);
    }
  };

  const handleKick = async (userId: string, name: string) => {
    const res = await fetch(`/api/v1/rooms/${code}/kick`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ userId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { room?: RoomSnapshot };
      if (json.room) setRoom(json.room);
      notify({ title: `Removed ${name} from the room`, tone: "info" });
    }
  };

  const handleLeave = async () => {
    await fetch(`/api/v1/rooms/${code}/leave`, {
      method: "POST",
      credentials: "same-origin",
    });
    router.push("/rooms/join");
  };

  const handleCloseRoom = async () => {
    await fetch(`/api/v1/rooms/${code}/close`, {
      method: "POST",
      credentials: "same-origin",
    });
    router.push("/rooms/join");
  };

  const openHostSettings = () => {
    if (!room) return;
    setDraftName(room.name);
    setDraftTarget(room.wordTarget);
    setDraftTimer((room.turnTimerSeconds as 0 | 15 | 20 | 30) ?? 20);
    setDraftCap(room.maxPlayers);
    setDraftShowHistory(room.showHistory ?? true);
    setSettingsOpen(true);
  };

  const handleSaveSettings = async () => {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/v1/rooms/${code}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: draftName.trim(),
          wordTarget: draftTarget,
          turnTimerSeconds: draftTimer,
          maxPlayers: draftCap,
          showHistory: draftShowHistory,
        }),
      });
      const json = (await res.json()) as {
        room?: RoomSnapshot;
        error?: { message?: string };
      };
      if (!res.ok) {
        notify({
          title: "Could not save settings",
          description: json.error?.message,
          tone: "danger",
        });
        return;
      }
      if (json.room) setRoom(json.room);
      setSettingsOpen(false);
      notify({ title: "Room settings updated for everyone", tone: "success" });
    } finally {
      setActionBusy(false);
    }
  };

  const openInviteFriends = async () => {
    setInviteOpen(true);
    const res = await fetch("/api/v1/friends", {
      cache: "no-store",
      credentials: "same-origin",
    });
    if (res.ok) {
      const json = (await res.json()) as { friends?: FriendSummary[] };
      setFriends(json.friends ?? []);
    }
  };

  const handleInviteFriend = async (friend: FriendSummary) => {
    setInvitingId(friend.userId);
    try {
      const res = await fetch("/api/v1/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ friendUserId: friend.userId, roomCode: code }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        notify({
          title: "Could not invite friend",
          description: json.error?.message,
          tone: "warning",
        });
        return;
      }
      notify({ title: `Invited ${friend.displayName}`, tone: "success" });
    } finally {
      setInvitingId(null);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      notify({ title: `Copied room code ${code}`, tone: "success" });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify({ title: `Code: ${code}`, tone: "warning" });
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="h-72 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
      </AppShell>
    );
  }

  if (needPassword) {
    return (
      <AppShell maxWidthClass="max-w-md">
        <Card padding="lg" className="mt-10">
          <div className="mb-4 flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent-ink)]">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-heading text-lg font-extrabold">Room {code}</h1>
              <p className="text-xs text-[var(--text-muted)]">Password required to enter.</p>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void joinRoom(pwInput);
            }}
            className="space-y-4"
          >
            <Input
              label="Password"
              type="password"
              value={pwInput}
              onChange={(e) => setPwInput(e.target.value)}
              error={pwError}
              autoFocus
            />
            <div className="flex gap-2">
              <Link
                href="/rooms/join"
                className={buttonClassName({ variant: "outline", size: "md" })}
              >
                Back
              </Link>
              <Button type="submit" variant="primary" size="md" fullWidth>
                Unlock Lobby
              </Button>
            </div>
          </form>
        </Card>
      </AppShell>
    );
  }

  if (roomError || !room) {
    return (
      <AppShell maxWidthClass="max-w-3xl">
        <PageHeader eyebrow="Room Lobby" title="Room unavailable" />
        <Card>
          <EmptyState
            icon={<AlertCircle className="h-5 w-5 text-[var(--danger)]" aria-hidden="true" />}
            title="Cannot enter this lobby"
            description={roomError || "This room does not exist or has expired."}
            action={
              <div className="flex flex-wrap justify-center gap-2.5">
                <Link
                  href="/rooms/join"
                  className={buttonClassName({ variant: "outline", size: "sm" })}
                >
                  Browse Rooms
                </Link>
                <Link
                  href="/rooms/create"
                  className={buttonClassName({ variant: "primary", size: "sm" })}
                >
                  Create New Room
                </Link>
              </div>
            }
          />
        </Card>
      </AppShell>
    );
  }

  const me = room.players.find((p) => p.userId === profile?.userId);
  const emptySlots = Math.max(0, room.maxPlayers - room.players.length);
  const readyNonHost = room.players.every((p) => p.isHost || p.isReady);
  const canStart = room.isHost && room.players.length >= 2 && readyNonHost && room.status === "waiting";

  return (
    <AppShell>
      {/* Match Start Countdown Banner */}
      {room.status === "starting" && (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-5 flex flex-col items-center justify-center rounded-[16px] border-2 border-[var(--primary)] bg-[var(--primary-soft)] px-6 py-6 text-center"
        >
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
            Match Starting
          </p>
          <p className="mt-1 font-heading text-5xl font-extrabold tabular-nums text-[var(--primary)]">
            {countdownDisplay ?? 3}
          </p>
          <p className="mt-1 text-sm text-[var(--text-body)]">
            Assigning fair turn order &amp; picking a starting word...
          </p>
        </div>
      )}

      <PageHeader
        eyebrow={`${room.visibility === "public" ? "Public" : "Private"} · ${room.accessMode.replace("_", " ")}`}
        title={room.name}
        description="Real-time lobby — all players see the exact same roster, rules, and match start countdown."
        actions={
          <div className="flex flex-wrap gap-2">
            {room.isHost && room.status === "waiting" && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Settings className="h-4 w-4" aria-hidden="true" />}
                onClick={openHostSettings}
              >
                Edit Settings
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void openInviteFriends()}
            >
              Invite Friends
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setLeaveOpen(true)}
            >
              Leave
            </Button>
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Players roster */}
        <Card className="lg:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>
                Players ({room.playerCount} / {room.maxPlayers})
              </CardTitle>
              <CardDescription className="flex items-center gap-2">
                <Avatar
                  name={room.hostName}
                  avatarUrl={room.hostAvatarUrl}
                  size="xs"
                />
                <span>Hosted by {room.hostName}</span>
              </CardDescription>
            </div>
            <Badge
              variant={
                room.status === "starting"
                  ? "yellow"
                  : room.status === "playing"
                    ? "green"
                    : "blue"
              }
            >
              {room.status === "starting"
                ? "Starting..."
                : room.status === "playing"
                  ? "In Match"
                  : "Waiting"}
            </Badge>
          </CardHeader>

          <ul className="grid gap-3 sm:grid-cols-2">
            {room.players.map((player) => (
              <li
                key={player.userId}
                className={cn(
                  "flex items-center justify-between gap-2.5 rounded-[14px] border p-3.5",
                  player.userId === profile?.userId
                    ? "border-[var(--primary)]/40 bg-[var(--primary-soft)]/35"
                    : "border-[var(--border)] bg-[var(--bg)]"
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar
                    name={player.displayName}
                    avatarUrl={player.avatarUrl}
                    size="md"
                    status={
                      player.connectionState === "disconnected"
                        ? "offline"
                        : player.presenceStatus
                    }
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-bold text-[var(--text)]">
                      {player.displayName}
                      {player.isHost && (
                        <Shield
                          className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]"
                          aria-label="Host"
                        />
                      )}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                      <span className="tabular-nums">#{player.uid}</span>
                      {player.connectionState === "disconnected" && (
                        <span className="inline-flex items-center gap-1 text-[var(--danger)]">
                          <WifiOff className="h-3 w-3" aria-hidden="true" />
                          Reconnecting
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge variant={player.isReady || player.isHost ? "green" : "neutral"}>
                    {player.isHost ? "Host" : player.isReady ? "Ready" : "Waiting"}
                  </Badge>
                  {room.isHost && !player.isHost && room.status === "waiting" && (
                    <button
                      type="button"
                      onClick={() => void handleKick(player.userId, player.displayName)}
                      aria-label={`Remove ${player.displayName}`}
                      title="Remove player"
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] border border-[var(--border)] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}

            {Array.from({ length: emptySlots }).map((_, idx) => (
              <li
                key={`empty-${idx}`}
                className="flex items-center gap-3 rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)]/40 p-3.5 text-xs font-medium text-[var(--text-muted)]"
              >
                <span className="inline-flex h-10.5 w-10.5 shrink-0 items-center justify-center rounded-full border border-dashed border-[var(--border-strong)] font-bold">
                  {room.players.length + idx + 1}
                </span>
                Open slot — invite a friend
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col gap-2.5 border-t border-[var(--border)] pt-5 sm:flex-row sm:items-center sm:justify-between">
            {!room.isHost ? (
              <Button
                variant={me?.isReady ? "outline" : "success"}
                size="lg"
                loading={actionBusy}
                disabled={room.status !== "waiting"}
                onClick={() => void handleToggleReady()}
                leftIcon={me?.isReady ? undefined : <Check className="h-4.5 w-4.5" aria-hidden="true" />}
              >
                {me?.isReady ? "Set Not Ready" : "I'm Ready"}
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 className="h-4 w-4 text-[var(--danger)]" aria-hidden="true" />}
                className="text-[var(--danger)]"
                onClick={() => setCloseOpen(true)}
              >
                Close Room
              </Button>
            )}

            {room.isHost ? (
              <div className="flex flex-col items-stretch gap-1 sm:items-end">
                <Button
                  variant="primary"
                  size="lg"
                  loading={actionBusy}
                  disabled={!canStart}
                  onClick={() => void handleStart()}
                  leftIcon={<Play className="h-4.5 w-4.5" aria-hidden="true" />}
                >
                  Start Match
                </Button>
                {!canStart && room.status === "waiting" && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {room.players.length < 2
                      ? "Requires at least 2 players to start."
                      : "Waiting for all players to mark ready."}
                  </p>
                )}
              </div>
            ) : room.status === "playing" && room.activeMatchId ? (
              <Link
                href={`/match/${room.activeMatchId}?mode=online&room=${code}`}
                className={buttonClassName({ variant: "primary", size: "lg" })}
              >
                Enter Match
              </Link>
            ) : (
              <p className="text-xs font-medium text-[var(--text-muted)]">
                Waiting for host to start the match...
              </p>
            )}
          </div>
        </Card>

        {/* Invite code & Settings summary */}
        <div className="space-y-5 lg:col-span-4">
          <Card>
            <p className="text-xs font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Room Code
            </p>
            <div className="mt-2 flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--bg)] px-4 py-3">
              <span className="font-heading text-2xl font-extrabold tracking-[0.2em] text-[var(--text)]">
                {room.code}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleCopy()}
                leftIcon={
                  copied ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )
                }
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </Card>

          <Card>
            <CardTitle className="mb-3 text-base">Match Settings</CardTitle>
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                  <Target className="h-4 w-4" aria-hidden="true" />
                  Word Target
                </dt>
                <dd className="font-semibold tabular-nums text-[var(--text)]">
                  {room.wordTarget} words
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  Turn Timer
                </dt>
                <dd className="font-semibold text-[var(--text)]">
                  {room.turnTimerSeconds === 0
                    ? "Off"
                    : `${room.turnTimerSeconds} seconds`}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  Capacity
                </dt>
                <dd className="font-semibold tabular-nums text-[var(--text)]">
                  {room.maxPlayers} players
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                  {room.showHistory === false ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                  )}
                  Word History
                </dt>
                <dd className="font-semibold text-[var(--text)]">
                  {room.showHistory === false ? "Hide history" : "Show history"}
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>

      {/* Host Edit Settings Modal */}
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Edit room settings"
        description="Changes sync live to everyone in the lobby."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSettingsOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={actionBusy}
              onClick={() => void handleSaveSettings()}
            >
              Save Settings
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Room name"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            maxLength={40}
          />
          <div>
            <p className="mb-1.5 text-sm font-semibold text-[var(--text)]">
              Word target ({WORD_TARGET_MIN}–{WORD_TARGET_MAX})
            </p>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {WORD_TARGET_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setDraftTarget(n)}
                  className={cn(
                    "cursor-pointer rounded-[9px] border px-2.5 py-1 text-xs font-semibold tabular-nums",
                    draftTarget === n
                      ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                      : "border-[var(--border)] text-[var(--text-body)]"
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <Input
              type="number"
              min={WORD_TARGET_MIN}
              max={WORD_TARGET_MAX}
              value={String(draftTarget)}
              onChange={(e) => setDraftTarget(Number(e.target.value))}
            />
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-[var(--text)]">
              Turn timer
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {([15, 20, 30, 0] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDraftTimer(sec)}
                  className={cn(
                    "cursor-pointer rounded-[9px] border py-2 text-xs font-semibold",
                    draftTimer === sec
                      ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                      : "border-[var(--border)] text-[var(--text-body)]"
                  )}
                >
                  {sec === 0 ? "Off" : `${sec}s`}
                </button>
              ))}
            </div>
          </div>
          <Input
            label="Room capacity (2–8)"
            type="number"
            min={Math.max(2, room.playerCount)}
            max={8}
            value={String(draftCap)}
            onChange={(e) => setDraftCap(Number(e.target.value))}
          />
          <HistoryModeField
            value={draftShowHistory}
            onChange={setDraftShowHistory}
            compact
          />
        </div>
      </Modal>

      {/* Invite Friends Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={`Invite friends to ${room.code}`}
        description="Friends receive an in-app notification to accept and join this lobby."
        size="sm"
      >
        {friends.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="No friends yet"
            description="Add friends by their 6-digit UID on the Friends page."
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {friends.map((friend) => (
              <li
                key={friend.userId}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar
                    name={friend.displayName}
                    avatarUrl={friend.avatarUrl}
                    size="sm"
                    status={friend.presenceStatus}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--text)]">
                      {friend.displayName}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {friend.presenceStatus === "online" ? "Online" : "Offline"}
                    </p>
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  loading={invitingId === friend.userId}
                  disabled={!friend.allowRoomInvites}
                  onClick={() => void handleInviteFriend(friend)}
                >
                  {friend.allowRoomInvites ? "Invite" : "Off"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave this room?"
        description={
          room.isHost && room.players.length > 1
            ? "Host ownership will transfer automatically to the next player."
            : "Leaving an empty room will close it."
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLeaveOpen(false)} autoFocus>
              Stay
            </Button>
            <Button variant="danger" onClick={() => void handleLeave()}>
              Leave Room
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-body)]">
          Exit room <strong>{room.code}</strong>?
        </p>
      </Modal>

      <Modal
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        title="Close this room?"
        description="All players will be notified and pending invitations will expire."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCloseOpen(false)} autoFocus>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleCloseRoom()}>
              Close Room
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-body)]">
          This permanently closes room <strong>{room.code}</strong>.
        </p>
      </Modal>
    </AppShell>
  );
}

export default function RoomLobbyPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="h-64 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
        </AppShell>
      }
    >
      <RoomLobbyInner />
    </Suspense>
  );
}
