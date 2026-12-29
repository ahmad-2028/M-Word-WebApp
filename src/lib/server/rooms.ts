import crypto from "node:crypto";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { z } from "zod";
import {
  ROOM_CAPACITY_MAX,
  ROOM_CAPACITY_MIN,
  WORD_TARGET_MAX,
  WORD_TARGET_MIN,
  type RoomSnapshot,
} from "@/lib/room-types";
import { ONLINE_STATUS_SQL } from "@/lib/server/social";

if (typeof window !== "undefined") {
  throw new Error("src/lib/server/rooms.ts cannot be imported in client code.");
}

export const COUNTDOWN_SECONDS = 3;

const STARTING_WORDS = [
  "anchor",
  "beacon",
  "bridge",
  "canvas",
  "clover",
  "compass",
  "crater",
  "ember",
  "forest",
  "garden",
  "harbor",
  "island",
  "jungle",
  "lantern",
  "marble",
  "meadow",
  "nectar",
  "orchid",
  "planet",
  "quartz",
  "ripple",
  "silver",
  "summit",
  "temple",
  "timber",
  "valley",
  "velvet",
  "willow",
  "window",
  "zephyr",
];

export function pickStartingWord(): string {
  return STARTING_WORDS[crypto.randomInt(0, STARTING_WORDS.length)].toUpperCase();
}

export function hashRoomPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyRoomPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 32);
  const stored = Buffer.from(keyHex, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function shuffleFair<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const roomSettingsSchema = z
  .object({
    name: z
      .string()
      .trim()
      .max(40, "Room name must be 40 characters or fewer.")
      .optional(),
    visibility: z.enum(["private", "public"]).optional(),
    accessMode: z.enum(["open", "invite_only", "password"]).optional(),
    password: z.string().min(4, "Password must be at least 4 characters.").max(32).nullable().optional(),
    wordTarget: z
      .number()
      .int("Word target must be a whole number.")
      .min(WORD_TARGET_MIN, `Word target must be at least ${WORD_TARGET_MIN}.`)
      .max(WORD_TARGET_MAX, `Word target cannot exceed ${WORD_TARGET_MAX}.`)
      .optional(),
    turnTimerSeconds: z
      .union([z.literal(0), z.literal(15), z.literal(20), z.literal(30)])
      .optional(),
    minWordLength: z.number().int().min(2).max(6).optional(),
    livesPerPlayer: z.number().int().min(1).max(5).optional(),
    showHistory: z.boolean().optional(),
    maxPlayers: z
      .number()
      .int()
      .min(ROOM_CAPACITY_MIN, `Minimum capacity is ${ROOM_CAPACITY_MIN} players.`)
      .max(ROOM_CAPACITY_MAX, `Maximum capacity is ${ROOM_CAPACITY_MAX} players.`)
      .optional(),
  })
  .strict();

type Queryable = Pool | PoolConnection;

/**
 * Transitions a room from 'starting' -> 'playing' atomically once its DB countdown completes.
 * Creates authoritative `matches` and `match_players` rows with a fair randomized turn order
 * and a valid English starting word.
 */
export async function finalizeCountdownIfReady(
  pool: Pool,
  roomCode: string
): Promise<void> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [roomRows] = await conn.execute<RowDataPacket[]>(
      `SELECT id, code, status, active_match_id, word_target, turn_timer_seconds,
              min_word_length, lives_per_player, show_history,
              (countdown_ends_at IS NOT NULL AND countdown_ends_at <= NOW(3)) AS countdown_done
       FROM game_rooms
       WHERE code = ?
       LIMIT 1
       FOR UPDATE`,
      [roomCode]
    );

    if (roomRows.length === 0) {
      await conn.rollback();
      return;
    }

    const room = roomRows[0];
    if (room.status !== "starting" || !Boolean(room.countdown_done) || room.active_match_id) {
      await conn.rollback();
      return;
    }

    const [memberRows] = await conn.execute<RowDataPacket[]>(
      `SELECT user_id
       FROM room_players
       WHERE room_id = ? AND left_at IS NULL AND kicked_at IS NULL
       ORDER BY seat_order ASC, joined_at ASC`,
      [room.id]
    );

    if (memberRows.length < 2) {
      // Revert cleanly to waiting if someone dropped out during countdown
      await conn.execute(
        `UPDATE game_rooms
         SET status = 'waiting', countdown_ends_at = NULL, version = version + 1
         WHERE id = ?`,
        [room.id]
      );
      await conn.commit();
      return;
    }

    const ordered = shuffleFair(memberRows.map((m) => m.user_id as string));
    const matchId = crypto.randomUUID();
    const startingWord = pickStartingWord();
    const requiredLetter = startingWord[startingWord.length - 1];
    const firstTurnUserId = ordered[0];
    const timerSec = Number(room.turn_timer_seconds);

    await conn.execute(
      `INSERT INTO matches (
        id, room_id, room_code, status, word_target, turn_timer_seconds,
        min_word_length, lives_per_player, show_history, starting_word, current_word,
        required_letter, current_turn_user_id, turn_seq, turn_deadline_at
      ) VALUES (
        ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1,
        CASE WHEN ? > 0 THEN NOW(3) + INTERVAL ? SECOND ELSE NULL END
      )`,
      [
        matchId,
        room.id,
        room.code,
        room.word_target,
        timerSec,
        room.min_word_length,
        room.lives_per_player,
        room.show_history === undefined ? 1 : Number(Boolean(room.show_history)),
        startingWord,
        startingWord,
        requiredLetter,
        firstTurnUserId,
        timerSec,
        timerSec,
      ]
    );

    for (let i = 0; i < ordered.length; i++) {
      await conn.execute(
        `INSERT INTO match_players (match_id, user_id, turn_order, score, lives_remaining)
         VALUES (?, ?, ?, 0, ?)`,
        [matchId, ordered[i], i + 1, room.lives_per_player]
      );
      await conn.execute(
        `UPDATE room_players SET seat_order = ? WHERE room_id = ? AND user_id = ?`,
        [i + 1, room.id, ordered[i]]
      );
    }

    await conn.execute(
      `UPDATE game_rooms
       SET status = 'playing', active_match_id = ?, version = version + 1
       WHERE id = ?`,
      [matchId, room.id]
    );

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function getRoomSnapshot(
  db: Queryable,
  roomCode: string,
  viewerUserId: string
): Promise<RoomSnapshot | null> {
  const [roomRows] = await db.execute<RowDataPacket[]>(
    `SELECT
      r.id, r.code, r.name, r.host_id, r.visibility, r.access_mode,
      r.password_hash IS NOT NULL AS has_password,
      r.status, r.word_target, r.turn_timer_seconds, r.min_word_length,
      r.lives_per_player, r.show_history, r.max_players, r.version, r.countdown_ends_at,
      GREATEST(0, COALESCE(TIMESTAMPDIFF(MICROSECOND, NOW(3), r.countdown_ends_at) DIV 1000, 0)) AS countdown_remaining_ms,
      r.active_match_id, r.expires_at, r.created_at,
      (r.expires_at <= NOW(3)) AS is_expired,
      hp.uid AS host_uid, hp.display_name AS host_name, hp.avatar_url AS host_avatar_url,
      m.starting_word
    FROM game_rooms r
    INNER JOIN profiles hp ON hp.user_id = r.host_id
    LEFT JOIN matches m ON m.id = r.active_match_id
    WHERE r.code = ?
    LIMIT 1`,
    [roomCode]
  );

  if (roomRows.length === 0) return null;
  const r = roomRows[0];

  const [playerRows] = await db.execute<RowDataPacket[]>(
    `SELECT
      rp.user_id,
      rp.seat_order,
      rp.is_ready,
      rp.connection_state,
      rp.joined_at,
      p.uid,
      p.display_name,
      p.avatar_url,
      ${ONLINE_STATUS_SQL} AS presence_status
    FROM room_players rp
    INNER JOIN profiles p ON p.user_id = rp.user_id
    WHERE rp.room_id = ?
      AND rp.left_at IS NULL
      AND rp.kicked_at IS NULL
    ORDER BY rp.seat_order ASC, rp.joined_at ASC`,
    [r.id]
  );

  let turnOrder: { userId: string; displayName: string; turnOrder: number }[] = [];
  if (r.active_match_id) {
    const [orderRows] = await db.execute<RowDataPacket[]>(
      `SELECT mp.user_id, mp.turn_order, p.display_name
       FROM match_players mp
       INNER JOIN profiles p ON p.user_id = mp.user_id
       WHERE mp.match_id = ?
       ORDER BY mp.turn_order ASC`,
      [r.active_match_id]
    );
    turnOrder = orderRows.map((o) => ({
      userId: o.user_id,
      displayName: o.display_name,
      turnOrder: Number(o.turn_order),
    }));
  }

  const players = playerRows.map((p) => ({
    userId: p.user_id as string,
    uid: p.uid as string,
    displayName: p.display_name as string,
    avatarUrl: (p.avatar_url as string | null) ?? null,
    seatOrder: Number(p.seat_order),
    isHost: p.user_id === r.host_id,
    isReady: Boolean(p.is_ready),
    presenceStatus: p.presence_status as "online" | "offline",
    connectionState: p.connection_state as "connected" | "disconnected",
    joinedAt: new Date(p.joined_at).toISOString(),
  }));

  const expired = Boolean(r.is_expired);
  const status = expired && r.status === "waiting" ? "closed" : r.status;
  const isMember = players.some((p) => p.userId === viewerUserId);

  return {
    id: r.id,
    code: r.code,
    name: r.name,
    hostId: r.host_id,
    hostName: r.host_name,
    hostUid: r.host_uid,
    hostAvatarUrl: r.host_avatar_url ?? null,
    visibility: r.visibility,
    accessMode: r.access_mode,
    hasPassword: Boolean(r.has_password),
    status,
    wordTarget: Number(r.word_target),
    turnTimerSeconds: Number(r.turn_timer_seconds),
    minWordLength: Number(r.min_word_length),
    livesPerPlayer: Number(r.lives_per_player),
    showHistory: r.show_history === undefined ? true : Boolean(r.show_history),
    maxPlayers: Number(r.max_players),
    playerCount: players.length,
    version: Number(r.version),
    countdownEndsAt: r.countdown_ends_at
      ? new Date(r.countdown_ends_at).toISOString()
      : null,
    countdownRemainingMs: Number(r.countdown_remaining_ms ?? 0),
    activeMatchId: r.active_match_id ?? null,
    startingWord: r.starting_word ?? null,
    turnOrder,
    expiresAt: new Date(r.expires_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
    players,
    isMember,
    isHost: r.host_id === viewerUserId,
  };
}
