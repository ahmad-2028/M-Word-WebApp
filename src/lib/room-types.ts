import type { PresenceStatus } from "@/lib/auth-types";

export const WORD_TARGET_PRESETS = [25, 50, 100, 200, 300] as const;
export const WORD_TARGET_MIN = 10;
export const WORD_TARGET_MAX = 500;
export const TURN_TIMER_OPTIONS = [15, 20, 30, 0] as const;
export const ROOM_CAPACITY_MIN = 2;
export const ROOM_CAPACITY_MAX = 8;

export type RoomAccessMode = "open" | "invite_only" | "password";
export type RoomStatus = "waiting" | "starting" | "playing" | "closed";

export interface RoomPlayerView {
  userId: string;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  seatOrder: number;
  isHost: boolean;
  isReady: boolean;
  presenceStatus: PresenceStatus;
  connectionState: "connected" | "disconnected";
  joinedAt: string;
}

export interface RoomSnapshot {
  id: string;
  code: string;
  name: string;
  hostId: string;
  hostName: string;
  hostUid: string;
  hostAvatarUrl: string | null;
  visibility: "private" | "public";
  accessMode: RoomAccessMode;
  hasPassword: boolean;
  status: RoomStatus;
  wordTarget: number;
  turnTimerSeconds: number;
  minWordLength: number;
  livesPerPlayer: number;
  showHistory: boolean;
  maxPlayers: number;
  playerCount: number;
  version: number;
  countdownEndsAt: string | null;
  countdownRemainingMs: number;
  activeMatchId: string | null;
  startingWord: string | null;
  turnOrder: { userId: string; displayName: string; turnOrder: number }[];
  expiresAt: string;
  createdAt: string;
  players: RoomPlayerView[];
  isMember: boolean;
  isHost: boolean;
}

export interface PublicRoomListItem {
  id: string;
  code: string;
  name: string;
  hostId: string;
  hostName: string;
  hostUid: string;
  hostAvatarUrl: string | null;
  visibility: "private" | "public";
  accessMode: RoomAccessMode;
  status: RoomStatus;
  wordTarget: number;
  turnTimerSeconds: number;
  minWordLength: number;
  livesPerPlayer: number;
  showHistory: boolean;
  maxPlayers: number;
  playerCount: number;
  expiresAt: string;
  createdAt: string;
}
