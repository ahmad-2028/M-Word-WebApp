export type AccountRole = "user" | "moderator" | "admin";
export type AccountStatus = "active" | "suspended" | "banned" | "deleted";
export type PresenceStatus = "online" | "offline";

export const AVATAR_PRESETS = [
  { key: "preset:cobalt", label: "Cobalt", bg: "#315CEB" },
  { key: "preset:emerald", label: "Emerald", bg: "#23845D" },
  { key: "preset:amber", label: "Amber", bg: "#D88B1C" },
  { key: "preset:coral", label: "Coral", bg: "#C24B54" },
  { key: "preset:teal", label: "Teal", bg: "#266D8A" },
  { key: "preset:slate", label: "Slate", bg: "#49566E" },
] as const;

export type AvatarPresetKey = (typeof AVATAR_PRESETS)[number]["key"];

export interface UserPrivacySettings {
  showOnlineStatus: boolean;
  showMatchStats: boolean;
  allowFriendRequests: boolean;
  allowRoomInvites: boolean;
}

export interface NotificationPreferences {
  friendRequests: boolean;
  gameInvites: boolean;
  system: boolean;
}

export interface OwnProfile {
  userId: string;
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: AccountRole;
  accountStatus: AccountStatus;
  presenceStatus: PresenceStatus;
  createdAt: string;
  stats: {
    totalMatches: number;
    totalWins: number;
    totalLosses: number;
    totalDraws: number;
    highestScore: number;
  };
  privacy: UserPrivacySettings;
  notifications: NotificationPreferences;
}

/**
 * Public-facing profile shape.
 * Intentionally omits email, role, and private preference flags.
 */
export interface PublicProfile {
  userId: string;
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  presenceStatus: PresenceStatus;
  accountStatus: AccountStatus;
  createdAt: string;
  stats: {
    totalMatches: number;
    totalWins: number;
    totalLosses: number;
    totalDraws: number;
    highestScore: number;
  } | null;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  googleConfigured: boolean;
  profile: OwnProfile | null;
}
