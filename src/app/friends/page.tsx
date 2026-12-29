"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Ban,
  Check,
  Gamepad2,
  LogIn,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/components/auth/auth-provider";
import type {
  BlockedUserItem,
  FriendRequestItem,
  FriendSummary,
  GameRoomSummary,
  LookupResult,
} from "@/lib/social-types";
import { cn } from "@/lib/cn";

type FriendTab = "all" | "online" | "requests" | "blocked";

export default function FriendsPage() {
  const router = useRouter();
  const { notify } = useToast();
  const { loading: authLoading, profile, refreshUnreadCount } = useAuth();

  const [tab, setTab] = useState<FriendTab>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestItem[]>([]);
  const [blocked, setBlocked] = useState<BlockedUserItem[]>([]);

  // Add Friend modal
  const [addOpen, setAddOpen] = useState(false);
  const [lookupUid, setLookupUid] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [foundPlayer, setFoundPlayer] = useState<LookupResult | null>(null);
  const [sendBusy, setSendBusy] = useState(false);

  // Invite to Game modal
  const [inviteTarget, setInviteTarget] = useState<FriendSummary | null>(null);
  const [myRooms, setMyRooms] = useState<GameRoomSummary[]>([]);
  const [inviteBusy, setInviteBusy] = useState(false);

  // Safety confirmation modal (remove or block)
  const [confirmAction, setConfirmAction] = useState<
    | { kind: "remove"; user: FriendSummary }
    | { kind: "block"; userId: string; displayName: string }
    | null
  >(null);

  const fetchFriends = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/friends", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        friends: FriendSummary[];
        incoming: FriendRequestItem[];
        outgoing: FriendRequestItem[];
        blocked: BlockedUserItem[];
      };
      setFriends(data.friends ?? []);
      setIncoming(data.incoming ?? []);
      setOutgoing(data.outgoing ?? []);
      setBlocked(data.blocked ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  const userId = profile?.userId ?? null;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const run = () => {
      fetch("/api/v1/friends", {
        cache: "no-store",
        credentials: "same-origin",
      })
        .then(async (res) => {
          if (!active || !res.ok) return;
          const data = (await res.json()) as {
            friends: FriendSummary[];
            incoming: FriendRequestItem[];
            outgoing: FriendRequestItem[];
            blocked: BlockedUserItem[];
          };
          if (!active) return;
          setFriends(data.friends ?? []);
          setIncoming(data.incoming ?? []);
          setOutgoing(data.outgoing ?? []);
          setBlocked(data.blocked ?? []);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    run();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") run();
    }, 20_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [userId]);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = lookupUid.replace(/\D/g, "").slice(0, 6);
    if (cleaned.length !== 6) {
      setLookupError("Enter an exact 6-digit numeric UID.");
      setFoundPlayer(null);
      return;
    }
    setLookupBusy(true);
    setLookupError("");
    setFoundPlayer(null);
    try {
      const res = await fetch(`/api/v1/friends/lookup?uid=${cleaned}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const json = (await res.json()) as {
        player?: LookupResult;
        error?: { message?: string };
      };
      if (!res.ok || !json.player) {
        setLookupError(json.error?.message || "Player not found.");
        return;
      }
      setFoundPlayer(json.player);
    } catch {
      setLookupError("Could not search right now. Please try again.");
    } finally {
      setLookupBusy(false);
    }
  };

  const handleSendRequest = async (uid: string) => {
    setSendBusy(true);
    try {
      const res = await fetch("/api/v1/friends/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ uid }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        notify({
          title: "Could not send request",
          description: json.error?.message || "Please try again.",
          tone: "danger",
        });
        return;
      }
      notify({
        title: "Friend request sent",
        description: `Pending approval from UID #${uid}.`,
        tone: "success",
      });
      setFoundPlayer((prev) =>
        prev ? { ...prev, relation: "outgoing_pending" } : null
      );
      void fetchFriends();
    } finally {
      setSendBusy(false);
    }
  };

  const handleRespondRequest = async (
    requestId: string,
    action: "accept" | "decline" | "cancel"
  ) => {
    try {
      const res = await fetch(`/api/v1/friends/requests/${requestId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        notify({
          title: "Action failed",
          description: json.error?.message || "Please refresh and try again.",
          tone: "danger",
        });
        return;
      }
      notify({
        title:
          action === "accept"
            ? "Friend request accepted!"
            : action === "decline"
              ? "Request declined"
              : "Request cancelled",
        tone: action === "accept" ? "success" : "info",
      });
      if (foundPlayer?.requestId === requestId && action === "accept") {
        setFoundPlayer((prev) => (prev ? { ...prev, relation: "friends" } : null));
      }
      void fetchFriends();
      void refreshUnreadCount();
    } catch {
      notify({ title: "Network error", tone: "danger" });
    }
  };

  const openInviteModal = async (friend: FriendSummary) => {
    setInviteTarget(friend);
    setMyRooms([]);
    try {
      const res = await fetch("/api/v1/rooms?scope=mine", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (res.ok) {
        const json = (await res.json()) as { rooms?: GameRoomSummary[] };
        setMyRooms(json.rooms ?? []);
      }
    } catch {
      // Optional list — user can still create a new room in one click
    }
  };

  const handleSendInvite = async (roomCode?: string) => {
    if (!inviteTarget) return;
    setInviteBusy(true);
    try {
      const res = await fetch("/api/v1/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          friendUserId: inviteTarget.userId,
          ...(roomCode ? { roomCode } : {}),
        }),
      });
      const json = (await res.json()) as {
        roomCode?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        notify({
          title: "Could not send invitation",
          description: json.error?.message || "Please try again.",
          tone: "danger",
        });
        return;
      }
      notify({
        title: `Invited ${inviteTarget.displayName}`,
        description: `Room ${json.roomCode} is ready — heading to the lobby.`,
        tone: "success",
      });
      const targetCode = json.roomCode;
      setInviteTarget(null);
      if (targetCode && !roomCode) {
        router.push(`/rooms/${targetCode}`);
      }
    } finally {
      setInviteBusy(false);
    }
  };

  const handleConfirmSafetyAction = async () => {
    if (!confirmAction) return;
    if (confirmAction.kind === "remove") {
      const res = await fetch(`/api/v1/friends/${confirmAction.user.userId}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        notify({
          title: `Removed ${confirmAction.user.displayName}`,
          tone: "info",
        });
        void fetchFriends();
      } else {
        notify({ title: "Could not remove friend", tone: "danger" });
      }
    } else {
      const res = await fetch("/api/v1/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ userId: confirmAction.userId }),
      });
      if (res.ok) {
        notify({
          title: `Blocked ${confirmAction.displayName}`,
          description: "They can no longer send you requests or invitations.",
          tone: "warning",
        });
        void fetchFriends();
      } else {
        notify({ title: "Could not block user", tone: "danger" });
      }
    }
    setConfirmAction(null);
  };

  const handleUnblock = async (user: BlockedUserItem) => {
    const res = await fetch(`/api/v1/blocks/${user.userId}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      notify({ title: `Unblocked ${user.displayName}`, tone: "success" });
      void fetchFriends();
    } else {
      notify({ title: "Could not unblock user", tone: "danger" });
    }
  };

  if (authLoading || (profile && loading)) {
    return (
      <AppShell>
        <div className="space-y-4">
          <div className="h-20 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
          <div className="h-64 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
        </div>
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell maxWidthClass="max-w-3xl">
        <PageHeader eyebrow="Social" title="Friends" />
        <Card>
          <EmptyState
            icon={<LogIn className="h-5 w-5" aria-hidden="true" />}
            title="Sign in to view friends"
            description="Add friends by 6-digit UID, see live online status, and send room invitations."
            action={
              <Link
                href="/login?next=/friends"
                className={buttonClassName({ variant: "primary", size: "md" })}
              >
                Continue with Google
              </Link>
            }
          />
        </Card>
      </AppShell>
    );
  }

  const q = search.trim().toLowerCase();
  const filteredFriends = friends.filter((f) => {
    if (tab === "online" && f.presenceStatus !== "online") return false;
    if (!q) return true;
    return f.displayName.toLowerCase().includes(q) || f.uid.includes(q);
  });

  const onlineCount = friends.filter((f) => f.presenceStatus === "online").length;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Social"
        title="Friends"
        description="Find players by 6-digit UID, see who is online, and invite them to a word chain."
        actions={
          <Button
            variant="primary"
            size="md"
            leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => {
              setLookupUid("");
              setLookupError("");
              setFoundPlayer(null);
              setAddOpen(true);
            }}
          >
            Add Friend
          </Button>
        }
      />

      <Card>
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Friends filter"
            className="flex gap-1 overflow-x-auto rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)] p-1"
          >
            {(
              [
                { id: "all", label: `All (${friends.length})` },
                { id: "online", label: `Online (${onlineCount})` },
                {
                  id: "requests",
                  label: `Requests${incoming.length > 0 ? ` (${incoming.length})` : ""}`,
                },
                { id: "blocked", label: `Blocked (${blocked.length})` },
              ] as { id: FriendTab; label: string }[]
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "shrink-0 cursor-pointer rounded-[9px] px-3.5 py-2 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150",
                    active
                      ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {(tab === "all" || tab === "online") && (
            <div className="w-full lg:w-64">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by name or UID..."
                aria-label="Filter friends"
                leftSlot={<Search className="h-4 w-4" aria-hidden="true" />}
              />
            </div>
          )}
        </div>

        {/* All / Online Friends */}
        {(tab === "all" || tab === "online") &&
          (filteredFriends.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
              title={
                tab === "online"
                  ? "No friends online right now"
                  : q
                    ? "No matching friends"
                    : "Your friends list is empty"
              }
              description={
                tab === "online"
                  ? "Friends appear online automatically when their tab is active."
                  : "Search any player by their 6-digit UID to send a friend request."
              }
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setAddOpen(true)}
                >
                  Find by UID
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {filteredFriends.map((friend) => (
                <li
                  key={friend.userId}
                  className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <Avatar
                      name={friend.displayName}
                      avatarUrl={friend.avatarUrl}
                      size="md"
                      status={friend.presenceStatus}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-[var(--text)]">
                          {friend.displayName}
                        </p>
                        <Badge
                          variant={
                            friend.presenceStatus === "online" ? "green" : "neutral"
                          }
                        >
                          {friend.presenceStatus === "online" ? "Online" : "Offline"}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs font-medium tabular-nums text-[var(--text-muted)]">
                        UID #{friend.uid}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant={friend.presenceStatus === "online" ? "primary" : "secondary"}
                      size="sm"
                      disabled={!friend.allowRoomInvites}
                      leftIcon={<Gamepad2 className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => void openInviteModal(friend)}
                    >
                      {friend.allowRoomInvites ? "Invite to Game" : "Invites off"}
                    </Button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({ kind: "remove", user: friend })
                      }
                      aria-label={`Remove ${friend.displayName}`}
                      title="Remove friend"
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          kind: "block",
                          userId: friend.userId,
                          displayName: friend.displayName,
                        })
                      }
                      aria-label={`Block ${friend.displayName}`}
                      title="Block user"
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
                    >
                      <Ban className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ))}

        {/* Requests Tab */}
        {tab === "requests" && (
          <div className="space-y-6">
            <div>
              <h2 className="mb-3 font-heading text-sm font-bold text-[var(--text)]">
                Incoming Requests ({incoming.length})
              </h2>
              {incoming.length === 0 ? (
                <p className="rounded-[12px] border border-dashed border-[var(--border-strong)] p-5 text-center text-xs text-[var(--text-muted)]">
                  No pending incoming friend requests.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)] rounded-[12px] border border-[var(--border)]">
                  {incoming.map((req) => (
                    <li
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <Avatar
                          name={req.displayName}
                          avatarUrl={req.avatarUrl}
                          size="sm"
                          status={req.presenceStatus}
                        />
                        <div>
                          <p className="text-sm font-bold text-[var(--text)]">
                            {req.displayName}
                          </p>
                          <p className="text-xs tabular-nums text-[var(--text-muted)]">
                            UID #{req.uid}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="success"
                          size="sm"
                          leftIcon={<Check className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => void handleRespondRequest(req.id, "accept")}
                        >
                          Accept
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<X className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => void handleRespondRequest(req.id, "decline")}
                        >
                          Decline
                        </Button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              kind: "block",
                              userId: req.userId,
                              displayName: req.displayName,
                            })
                          }
                          aria-label={`Block ${req.displayName}`}
                          title="Block user"
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                        >
                          <Ban className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h2 className="mb-3 font-heading text-sm font-bold text-[var(--text)]">
                Sent Requests ({outgoing.length})
              </h2>
              {outgoing.length === 0 ? (
                <p className="rounded-[12px] border border-dashed border-[var(--border-strong)] p-5 text-center text-xs text-[var(--text-muted)]">
                  No outgoing friend requests waiting.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)] rounded-[12px] border border-[var(--border)]">
                  {outgoing.map((req) => (
                    <li
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <Avatar
                          name={req.displayName}
                          avatarUrl={req.avatarUrl}
                          size="sm"
                        />
                        <div>
                          <p className="text-sm font-bold text-[var(--text)]">
                            {req.displayName}
                          </p>
                          <p className="text-xs tabular-nums text-[var(--text-muted)]">
                            UID #{req.uid} · Pending
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRespondRequest(req.id, "cancel")}
                      >
                        Cancel
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Blocked Users Tab */}
        {tab === "blocked" &&
          (blocked.length === 0 ? (
            <EmptyState
              icon={<Ban className="h-5 w-5" aria-hidden="true" />}
              title="No blocked users"
              description="Blocked players cannot send you friend requests or game invitations."
            />
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {blocked.map((user) => (
                <li
                  key={user.userId}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-3">
                    <Avatar
                      name={user.displayName}
                      avatarUrl={user.avatarUrl}
                      size="sm"
                    />
                    <div>
                      <p className="text-sm font-bold text-[var(--text)]">
                        {user.displayName}
                      </p>
                      <p className="text-xs tabular-nums text-[var(--text-muted)]">
                        UID #{user.uid}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleUnblock(user)}
                  >
                    Unblock
                  </Button>
                </li>
              ))}
            </ul>
          ))}
      </Card>

      {/* Add Friend by 6-digit UID Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add friend by UID"
        description={`Your own UID is #${profile.uid}. Enter another player's 6-digit UID.`}
        size="sm"
      >
        <form onSubmit={(e) => void handleLookup(e)} className="space-y-4">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                label="6-digit UID"
                inputMode="numeric"
                value={lookupUid}
                onChange={(e) => {
                  setLookupUid(e.target.value.replace(/\D/g, "").slice(0, 6));
                  if (lookupError) setLookupError("");
                }}
                placeholder="004207"
                className="font-heading font-extrabold tracking-[0.18em] tabular-nums"
                error={lookupError}
                autoFocus
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              loading={lookupBusy}
              className="h-11"
            >
              Find
            </Button>
          </div>
        </form>

        {foundPlayer && (
          <div className="mt-5 rounded-[14px] border border-[var(--border)] bg-[var(--bg)] p-4">
            <div className="flex items-center gap-3.5">
              <Avatar
                name={foundPlayer.displayName}
                avatarUrl={foundPlayer.avatarUrl}
                size="md"
                status={foundPlayer.presenceStatus}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-[var(--text)]">
                  {foundPlayer.displayName}
                </p>
                <p className="text-xs tabular-nums text-[var(--text-muted)]">
                  UID #{foundPlayer.uid} ·{" "}
                  {foundPlayer.presenceStatus === "online" ? "Online" : "Offline"}
                </p>
              </div>
            </div>

            <div className="mt-4">
              {foundPlayer.relation === "self" ? (
                <Badge variant="neutral">That&apos;s your account</Badge>
              ) : foundPlayer.relation === "friends" ? (
                <Badge variant="green">
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Already friends
                </Badge>
              ) : foundPlayer.relation === "outgoing_pending" ? (
                <Badge variant="yellow">Friend request pending</Badge>
              ) : foundPlayer.relation === "incoming_pending" && foundPlayer.requestId ? (
                <Button
                  variant="success"
                  fullWidth
                  size="sm"
                  onClick={() =>
                    void handleRespondRequest(foundPlayer.requestId!, "accept")
                  }
                >
                  Accept Incoming Request
                </Button>
              ) : foundPlayer.relation === "blocked_by_me" ? (
                <Badge variant="red">You blocked this user</Badge>
              ) : foundPlayer.relation === "blocked_me" ? (
                <Badge variant="red">Unavailable</Badge>
              ) : !foundPlayer.allowFriendRequests ? (
                <Badge variant="neutral">Not accepting requests</Badge>
              ) : (
                <Button
                  variant="primary"
                  fullWidth
                  size="sm"
                  loading={sendBusy}
                  leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => void handleSendRequest(foundPlayer.uid)}
                >
                  Add Friend
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Invite Friend to Room Modal */}
      <Modal
        open={Boolean(inviteTarget)}
        onClose={() => setInviteTarget(null)}
        title={inviteTarget ? `Invite ${inviteTarget.displayName}` : "Invite friend"}
        description="Send an invite to an open lobby or create a fresh private room."
        size="sm"
      >
        <div className="space-y-4">
          {myRooms.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Your open rooms
              </p>
              <ul className="space-y-2">
                {myRooms.map((room) => (
                  <li
                    key={room.id}
                    className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--text)]">
                        {room.name}
                      </p>
                      <p className="text-xs tabular-nums text-[var(--text-muted)]">
                        Code {room.code}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={inviteBusy}
                      onClick={() => void handleSendInvite(room.code)}
                    >
                      Invite
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Button
            variant="primary"
            fullWidth
            loading={inviteBusy}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void handleSendInvite()}
          >
            Create New Room &amp; Invite
          </Button>
        </div>
      </Modal>

      {/* Confirm Remove / Block Modal */}
      <Modal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction?.kind === "block"
            ? `Block ${confirmAction.displayName}?`
            : confirmAction?.kind === "remove"
              ? `Remove ${confirmAction.user.displayName}?`
              : "Confirm"
        }
        description={
          confirmAction?.kind === "block"
            ? "Blocking removes this friendship and prevents future requests and game invitations."
            : "You can add this player again anytime using their 6-digit UID."
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmAction(null)} autoFocus>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleConfirmSafetyAction()}
            >
              {confirmAction?.kind === "block" ? "Block user" : "Remove friend"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-body)]">
          Please confirm this action.
        </p>
      </Modal>
    </AppShell>
  );
}
