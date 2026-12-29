"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bell,
  Check,
  CheckCheck,
  Gamepad2,
  LogIn,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonClassName } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/components/auth/auth-provider";
import type { NotificationItem, NotificationType } from "@/lib/social-types";
import { cn } from "@/lib/cn";

type Filter = "all" | "friends" | "invites" | "system";

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function getCategory(type: NotificationType): Filter {
  if (type === "friend_request" || type === "friend_request_accepted") return "friends";
  if (
    type === "game_invite" ||
    type === "game_invite_accepted" ||
    type === "game_invite_declined"
  ) {
    return "invites";
  }
  return "system";
}

function getTypeIcon(type: NotificationType) {
  switch (type) {
    case "friend_request":
      return UserPlus;
    case "friend_request_accepted":
      return UserCheck;
    case "game_invite":
    case "game_invite_accepted":
    case "game_invite_declined":
      return Gamepad2;
    default:
      return Sparkles;
  }
}

export default function NotificationsPage() {
  const router = useRouter();
  const { notify } = useToast();
  const { loading: authLoading, profile, setUnreadNotifications } = useAuth();

  const [filter, setFilter] = useState<Filter>("all");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/notifications", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications: NotificationItem[];
        unreadCount: number;
      };
      setItems(data.notifications ?? []);
      setUnreadNotifications(data.unreadCount ?? 0);
    } finally {
      setLoading(false);
    }
  }, [setUnreadNotifications]);

  const userId = profile?.userId ?? null;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetch("/api/v1/notifications", {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = (await res.json()) as {
          notifications: NotificationItem[];
          unreadCount: number;
        };
        if (!active) return;
        setItems(data.notifications ?? []);
        setUnreadNotifications(data.unreadCount ?? 0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, setUnreadNotifications]);

  const markAllRead = async () => {
    const res = await fetch("/api/v1/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ all: true }),
    });
    if (res.ok) {
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadNotifications(0);
      notify({ title: "All notifications marked read", tone: "success" });
    }
  };

  const markRead = async (id: string) => {
    const res = await fetch("/api/v1/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ ids: [id] }),
    });
    if (res.ok) {
      setItems((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        setUnreadNotifications(next.filter((n) => !n.isRead).length);
        return next;
      });
    }
  };

  const respondFriendRequest = async (
    notifId: string,
    requestId: string,
    action: "accept" | "decline"
  ) => {
    setBusyId(notifId);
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
          title: "Could not process request",
          description: json.error?.message || "Please try again.",
          tone: "danger",
        });
      } else {
        notify({
          title: action === "accept" ? "You are now friends!" : "Request declined",
          tone: action === "accept" ? "success" : "info",
        });
      }
      void loadNotifications();
    } finally {
      setBusyId(null);
    }
  };

  const respondGameInvite = async (
    notifId: string,
    inviteId: string,
    action: "accept" | "decline"
  ) => {
    setBusyId(notifId);
    try {
      const res = await fetch(`/api/v1/invites/${inviteId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as {
        roomCode?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        notify({
          title: "Invitation unavailable",
          description: json.error?.message || "This invitation may have expired.",
          tone: "warning",
        });
        void loadNotifications();
        return;
      }

      if (action === "accept" && json.roomCode) {
        notify({
          title: `Joining room ${json.roomCode}`,
          tone: "success",
        });
        router.push(`/rooms/${json.roomCode}`);
        return;
      }

      notify({ title: "Invitation declined", tone: "info" });
      void loadNotifications();
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || (profile && loading)) {
    return (
      <AppShell maxWidthClass="max-w-3xl">
        <div className="h-64 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell maxWidthClass="max-w-3xl">
        <PageHeader eyebrow="Inbox" title="Notifications" />
        <Card>
          <EmptyState
            icon={<LogIn className="h-5 w-5" aria-hidden="true" />}
            title="Sign in to view notifications"
            description="Friend requests, room invitations, and match alerts appear here."
            action={
              <Link
                href="/login?next=/notifications"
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

  const unreadCount = items.filter((n) => !n.isRead).length;
  const visible = items.filter(
    (n) => filter === "all" || getCategory(n.type) === filter
  );

  return (
    <AppShell maxWidthClass="max-w-3xl">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description="Friend requests, game invitations, and important system updates."
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={unreadCount === 0}
            leftIcon={<CheckCheck className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void markAllRead()}
          >
            Mark all read
          </Button>
        }
      />

      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
          <div
            role="tablist"
            aria-label="Filter notifications"
            className="inline-flex gap-1 overflow-x-auto"
          >
            {(
              [
                { id: "all", label: "All" },
                { id: "friends", label: "Friends" },
                { id: "invites", label: "Invites" },
                { id: "system", label: "System" },
              ] as { id: Filter; label: string }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    "cursor-pointer rounded-[10px] px-3 py-1.5 text-xs font-semibold transition-colors",
                    active
                      ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <Badge variant={unreadCount > 0 ? "blue" : "neutral"}>
            {unreadCount} unread
          </Badge>
        </div>

        {visible.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Bell className="h-5 w-5" aria-hidden="true" />}
              title="All caught up"
              description="New friend requests, game invitations, and alerts will show up here automatically."
            />
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {visible.map((item) => {
              const Icon = getTypeIcon(item.type);
              const isBusy = busyId === item.id;
              const frPending =
                item.type === "friend_request" &&
                item.actionState?.kind === "friend_request" &&
                item.actionState.status === "pending" &&
                item.referenceId;
              const giPending =
                item.type === "game_invite" &&
                item.actionState?.kind === "game_invite" &&
                item.actionState.status === "pending" &&
                !item.actionState.expired &&
                item.referenceId;
              const giUnavailable =
                item.type === "game_invite" &&
                item.actionState?.kind === "game_invite" &&
                (item.actionState.expired ||
                  item.actionState.status === "expired" ||
                  item.actionState.status === "cancelled");

              return (
                <li
                  key={item.id}
                  className={cn(
                    "flex items-start gap-3.5 px-4 py-4 transition-colors sm:px-5",
                    !item.isRead && "bg-[var(--primary-soft)]/35"
                  )}
                >
                  {item.actor ? (
                    <Avatar
                      name={item.actor.displayName}
                      avatarUrl={item.actor.avatarUrl}
                      size="sm"
                    />
                  ) : (
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary-soft)] text-[var(--primary)]">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                        {!item.isRead && (
                          <span
                            className="h-2 w-2 rounded-full bg-[var(--primary)]"
                            aria-label="Unread"
                          />
                        )}
                        {item.title}
                      </p>
                      <span className="text-xs text-[var(--text-muted)]">
                        {timeAgo(item.createdAt)}
                      </span>
                    </div>

                    <p className="mt-1 text-sm leading-relaxed text-[var(--text-body)]">
                      {item.body}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {frPending && (
                        <>
                          <Button
                            variant="success"
                            size="sm"
                            loading={isBusy}
                            leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() =>
                              void respondFriendRequest(
                                item.id,
                                item.referenceId!,
                                "accept"
                              )
                            }
                          >
                            Accept
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() =>
                              void respondFriendRequest(
                                item.id,
                                item.referenceId!,
                                "decline"
                              )
                            }
                          >
                            Decline
                          </Button>
                        </>
                      )}

                      {item.type === "friend_request" &&
                        item.actionState &&
                        item.actionState.status !== "pending" && (
                          <Badge
                            variant={
                              item.actionState.status === "accepted"
                                ? "green"
                                : "neutral"
                            }
                          >
                            {item.actionState.status}
                          </Badge>
                        )}

                      {giPending && (
                        <>
                          <Button
                            variant="primary"
                            size="sm"
                            loading={isBusy}
                            leftIcon={<Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() =>
                              void respondGameInvite(
                                item.id,
                                item.referenceId!,
                                "accept"
                              )
                            }
                          >
                            Accept &amp; Join Lobby
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() =>
                              void respondGameInvite(
                                item.id,
                                item.referenceId!,
                                "decline"
                              )
                            }
                          >
                            Decline
                          </Button>
                        </>
                      )}

                      {giUnavailable && (
                        <Badge variant="red">Expired / room unavailable</Badge>
                      )}

                      {item.type === "game_invite" &&
                        item.actionState?.status === "accepted" &&
                        !item.actionState.expired &&
                        item.actionState.roomCode && (
                          <Link
                            href={`/rooms/${item.actionState.roomCode}`}
                            className={buttonClassName({
                              variant: "secondary",
                              size: "sm",
                            })}
                          >
                            Open Room {item.actionState.roomCode}
                          </Link>
                        )}

                      {item.type === "game_invite" &&
                        item.actionState?.status === "declined" && (
                          <Badge variant="neutral">Declined</Badge>
                        )}

                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={() => void markRead(item.id)}
                          className="ml-auto cursor-pointer text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </AppShell>
  );
}
