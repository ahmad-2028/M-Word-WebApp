import type { PresenceStatus } from "@/lib/auth-types";

export type FriendRelation =
  | "none"
  | "self"
  | "friends"
  | "outgoing_pending"
  | "incoming_pending"
  | "blocked_by_me"
  | "blocked_me";

export interface FriendSummary {
  userId: string;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  presenceStatus: PresenceStatus;
  allowRoomInvites: boolean;
  friendsSince: string;
}

export interface FriendRequestItem {
  id: string;
  direction: "incoming" | "outgoing";
  status: "pending" | "accepted" | "declined" | "cancelled";
  userId: string;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  presenceStatus: PresenceStatus;
  createdAt: string;
}

export interface BlockedUserItem {
  userId: string;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  blockedAt: string;
}

export interface LookupResult {
  userId: string;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  presenceStatus: PresenceStatus;
  relation: FriendRelation;
  requestId: string | null;
  allowFriendRequests: boolean;
}

export interface GameRoomSummary {
  id: string;
  code: string;
  hostId: string;
  hostName: string;
  hostUid: string;
  name: string;
  visibility: "private" | "public";
  status: "waiting" | "playing" | "closed";
  turnTimerSeconds: number;
  minWordLength: number;
  livesPerPlayer: number;
  maxPlayers: number;
  expiresAt: string;
  createdAt: string;
}

export type NotificationType =
  | "friend_request"
  | "friend_request_accepted"
  | "game_invite"
  | "game_invite_accepted"
  | "game_invite_declined"
  | "system";

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  referenceId: string | null;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: string;
  actor: {
    userId: string;
    uid: string;
    displayName: string;
    avatarUrl: string | null;
  } | null;
  actionState: {
    kind: "friend_request" | "game_invite";
    status: string;
    expired?: boolean;
    roomCode?: string;
    roomStatus?: string;
  } | null;
}
