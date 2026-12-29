import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/admin";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;

  const pool = getDbPool();

  const [roomRows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      r.id,
      r.code,
      r.name,
      r.visibility,
      r.access_mode,
      r.status AS room_status,
      r.word_target,
      r.turn_timer_seconds,
      r.max_players,
      r.created_at,
      hp.display_name AS host_name,
      m.id AS match_id,
      m.status AS match_status,
      m.successful_word_count,
      m.current_word,
      m.required_letter,
      (SELECT COUNT(*) FROM room_players rp
       WHERE rp.room_id = r.id AND rp.left_at IS NULL AND rp.kicked_at IS NULL) AS player_count
    FROM game_rooms r
    INNER JOIN profiles hp ON hp.user_id = r.host_id
    LEFT JOIN matches m ON m.id = r.active_match_id
    WHERE r.status IN ('waiting', 'starting', 'playing')
      AND r.expires_at > NOW(3)
    ORDER BY r.status = 'playing' DESC, r.created_at DESC
    LIMIT 50`
  );

  // Attach joined player names cleanly
  const roomIds = roomRows.map((r) => r.id as string);
  const playersByRoom = new Map<string, { displayName: string; uid: string }[]>();

  if (roomIds.length > 0) {
    const placeholders = roomIds.map(() => "?").join(", ");
    const [playerRows] = await pool.execute<RowDataPacket[]>(
      `SELECT rp.room_id, p.display_name, p.uid
       FROM room_players rp
       INNER JOIN profiles p ON p.user_id = rp.user_id
       WHERE rp.room_id IN (${placeholders})
         AND rp.left_at IS NULL
         AND rp.kicked_at IS NULL
       ORDER BY rp.seat_order ASC`,
      roomIds
    );
    for (const pr of playerRows) {
      const list = playersByRoom.get(pr.room_id) ?? [];
      list.push({ displayName: pr.display_name, uid: pr.uid });
      playersByRoom.set(pr.room_id, list);
    }
  }

  return NextResponse.json(
    {
      games: roomRows.map((r) => ({
        roomId: r.id,
        roomCode: r.code,
        roomName: r.name,
        hostName: r.host_name,
        visibility: r.visibility,
        accessMode: r.access_mode,
        roomStatus: r.room_status,
        matchId: r.match_id ?? null,
        matchStatus: r.match_status ?? null,
        successfulWordCount: Number(r.successful_word_count ?? 0),
        wordTarget: Number(r.word_target),
        turnTimerSeconds: Number(r.turn_timer_seconds),
        maxPlayers: Number(r.max_players),
        playerCount: Number(r.player_count ?? 0),
        currentWord: r.current_word ?? null,
        requiredLetter: r.required_letter ?? null,
        players: playersByRoom.get(r.id) ?? [],
        createdAt: new Date(r.created_at).toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
