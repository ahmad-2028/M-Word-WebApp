"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Compass,
  KeyRound,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Target,
  Users,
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
import type { PublicRoomListItem, RoomSnapshot } from "@/lib/room-types";

export default function JoinRoomPage() {
  const router = useRouter();
  const { notify } = useToast();

  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);
  const [quickBusy, setQuickBusy] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoomListItem[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);

  // Password prompt modal
  const [pwRoomCode, setPwRoomCode] = useState<string | null>(null);
  const [pwValue, setPwValue] = useState("");
  const [pwError, setPwError] = useState("");

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/rooms?scope=public", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { rooms?: PublicRoomListItem[] };
      setPublicRooms(json.rooms ?? []);
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadRooms();
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [loadRooms]);

  const attemptJoin = async (targetCode: string, password?: string) => {
    setJoining(true);
    setError("");
    setPwError("");
    try {
      const res = await fetch(`/api/v1/rooms/${targetCode}/join`, {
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
        if (json.error?.code === "PASSWORD_REQUIRED") {
          setPwRoomCode(targetCode);
          setPwError("");
          return;
        }
        if (json.error?.code === "INVALID_PASSWORD") {
          setPwRoomCode(targetCode);
          setPwError(json.error.message || "Incorrect room password.");
          return;
        }
        setError(json.error?.message || "Could not join room.");
        notify({
          title: "Cannot join room",
          description: json.error?.message || "This room may be full or closed.",
          tone: "warning",
        });
        void loadRooms();
        return;
      }

      setPwRoomCode(null);
      setPwValue("");
      router.push(`/rooms/${targetCode}`);
    } catch {
      setError("Network error while joining room.");
    } finally {
      setJoining(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length !== 6) {
      setError("Enter a valid 6-character room code.");
      return;
    }
    void attemptJoin(cleaned);
  };

  const handleQuickMatch = async () => {
    setQuickBusy(true);
    try {
      const res = await fetch("/api/v1/matchmaking/join", {
        method: "POST",
        credentials: "same-origin",
      });
      const json = (await res.json()) as {
        room?: RoomSnapshot;
        matched?: boolean;
        error?: { message?: string };
      };
      if (!res.ok || !json.room) {
        notify({
          title: "Matchmaking unavailable",
          description: json.error?.message || "Please try again.",
          tone: "danger",
        });
        return;
      }
      notify({
        title: json.matched
          ? `Matched into ${json.room.code}!`
          : `Created public lobby ${json.room.code}`,
        description: json.matched
          ? "Get ready — mark Ready in the lobby."
          : "Waiting for another player to join.",
        tone: "success",
      });
      router.push(`/rooms/${json.room.code}`);
    } finally {
      setQuickBusy(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        eyebrow="Multiplayer"
        title="Online Rooms"
        description="Jump into Quick Match, join by 6-character code, or browse open public rooms."
        actions={
          <>
            <Button
              variant="accent"
              size="md"
              loading={quickBusy}
              leftIcon={<Zap className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleQuickMatch()}
            >
              Quick Match
            </Button>
            <Link
              href="/rooms/create"
              className={buttonClassName({ variant: "primary", size: "md" })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Room
            </Link>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Join with code</CardTitle>
              <CardDescription>Enter a friend&apos;s 6-character room code.</CardDescription>
            </div>
          </CardHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Room code"
              value={code}
              onChange={(e) => {
                setCode(
                  e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 6)
                );
                if (error) setError("");
              }}
              inputSize="lg"
              placeholder="MW4K9R"
              autoComplete="off"
              spellCheck={false}
              leftSlot={<KeyRound className="h-4.5 w-4.5" aria-hidden="true" />}
              error={error}
              className="font-heading font-extrabold tracking-[0.2em] uppercase"
            />
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={joining}
              rightIcon={<ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />}
            >
              Join Lobby
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Public Rooms</CardTitle>
              <CardDescription>Live open lobbies waiting for players.</CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void loadRooms()}
            >
              Refresh
            </Button>
          </CardHeader>

          {loadingRooms ? (
            <div className="h-36 animate-pulse rounded-[12px] bg-[var(--surface-subtle)]" />
          ) : publicRooms.length === 0 ? (
            <EmptyState
              icon={<Compass className="h-5 w-5" aria-hidden="true" />}
              title="No public rooms active"
              description="Click Quick Match to open a public lobby or create one with your own rules."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleQuickMatch()}
                >
                  Start Quick Match
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {publicRooms.map((room) => {
                const isFull = room.playerCount >= room.maxPlayers;
                return (
                  <li
                    key={room.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        name={room.hostName}
                        avatarUrl={room.hostAvatarUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-bold text-[var(--text)]">
                            {room.name}
                          </p>
                          <Badge variant="blue">{room.code}</Badge>
                          {room.accessMode === "password" && (
                            <Badge variant="yellow">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              Password
                            </Badge>
                          )}
                          {room.accessMode === "invite_only" && (
                            <Badge variant="outline">
                              <Mail className="h-3 w-3" aria-hidden="true" />
                              Invite only
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                          <span>Host: {room.hostName}</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            {room.playerCount}/{room.maxPlayers}
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Target className="h-3 w-3" aria-hidden="true" />
                            {room.wordTarget} words
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {room.turnTimerSeconds === 0
                              ? "Off"
                              : `${room.turnTimerSeconds}s`}
                          </span>
                        </p>
                      </div>
                    </div>
                    <Button
                      variant={isFull ? "outline" : "secondary"}
                      size="sm"
                      disabled={isFull || joining}
                      onClick={() => void attemptJoin(room.code)}
                    >
                      {isFull ? "Full" : "Join"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Password prompt modal */}
      <Modal
        open={Boolean(pwRoomCode)}
        onClose={() => {
          setPwRoomCode(null);
          setPwValue("");
          setPwError("");
        }}
        title={`Enter password for ${pwRoomCode}`}
        description="This room is password-protected by the host."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPwRoomCode(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={joining}
              onClick={() => {
                if (pwRoomCode) void attemptJoin(pwRoomCode, pwValue);
              }}
            >
              Join Room
            </Button>
          </>
        }
      >
        <Input
          label="Room password"
          type="password"
          value={pwValue}
          onChange={(e) => {
            setPwValue(e.target.value);
            if (pwError) setPwError("");
          }}
          error={pwError}
          autoFocus
        />
      </Modal>
    </AppShell>
  );
}
