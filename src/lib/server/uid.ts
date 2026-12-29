import crypto from "node:crypto";
import type { PoolConnection } from "mysql2/promise";
import { isDuplicateEntryError } from "@/lib/server/db";

/**
 * Generates a cryptographically random 6-digit numeric UID.
 * Leading zeros are preserved (e.g. "004819").
 */
export function generateSixDigitUid(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/**
 * Derives a clean lowercase base username matching ^[a-z0-9_]{3,24}$
 * from a display name or email prefix.
 */
export function deriveBaseUsername(source: string): string {
  const cleaned = source
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 18);
  if (cleaned.length >= 3) return cleaned;
  return "player";
}

export interface CreateProfileWithUidInput {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  usernameHint?: string;
  candidateUids?: string[];
  maxAttempts?: number;
}

/**
 * Inserts a new profile row with a guaranteed unique 6-digit UID
 * and a guaranteed unique lowercase username.
 * Retries automatically if the database UNIQUE constraint catches a collision.
 */
export async function insertProfileWithUniqueUid(
  conn: PoolConnection,
  input: CreateProfileWithUidInput
): Promise<{ uid: string; username: string }> {
  const maxAttempts = input.maxAttempts ?? 12;
  const presetQueue = [...(input.candidateUids ?? [])];
  const baseUsername = deriveBaseUsername(input.usernameHint || input.displayName);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const uid =
      presetQueue.length > 0 ? presetQueue.shift()! : generateSixDigitUid();

    if (!/^\d{6}$/.test(uid)) {
      throw new Error(`Invalid UID candidate generated: ${uid}`);
    }

    const suffix = attempt === 1 ? "" : `_${crypto.randomInt(100, 9999)}`;
    const username = `${baseUsername}${suffix}`.slice(0, 24);

    try {
      await conn.execute(
        `INSERT INTO profiles (
          user_id, uid, username, display_name, avatar_url, presence_status, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, 'online', NOW(3))`,
        [input.userId, uid, username, input.displayName, input.avatarUrl]
      );
      return { uid, username };
    } catch (err) {
      if (isDuplicateEntryError(err)) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("uq_profiles_uid") ||
          msg.includes("uq_profiles_username") ||
          msg.includes("uid") ||
          msg.includes("username")
        ) {
          if (attempt < maxAttempts) continue;
        }
      }
      throw err;
    }
  }

  throw new Error("Could not allocate a unique UID/username after maximum attempts.");
}
