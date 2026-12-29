export type AccountRole = "user" | "moderator" | "admin";
export type AccountStatus = "active" | "suspended" | "banned" | "deleted";
export type PresenceStatus = "online" | "offline";

export const AVATAR_PRESETS = [
  { key: "preset:slate", label: "Charcoal", bg: "#1E2428" },
  { key: "preset:emerald", label: "Forest", bg: "#216E50" },
  { key: "preset:amber", label: "Brass", bg: "#9A7432" },
  { key: "preset:coral", label: "Crimson", bg: "#9E4246" },
  { key: "preset:teal", label: "Harbor", bg: "#2D5F6F" },
  { key: "preset:cobalt", label: "Stone", bg: "#4A535B" },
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
