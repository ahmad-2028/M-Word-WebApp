import crypto from "node:crypto";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import {
  applyScoreDelta,
  rankPlayers,
  REMOVED_WORD_LABEL,
  SCORE_RULES,
  type RankedPlayer,
} from "@/core/game-engine";

if (typeof window !== "undefined") {
  throw new Error("src/lib/server/matches.ts cannot be imported in client code.");
}

export interface MatchPlayerSnapshot {
  userId: string;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  turnOrder: number;
  score: number;
  validWords: number;
  invalidPenalties: number;
  offensivePenalties: number;
  timeouts: number;
  streak: number;
  finalRank: number | null;
  result: "pending" | "win" | "loss" | "draw";
}

export interface MatchMoveSnapshot {
  id: string;
  turnSeq: number;
  userId: string;
  authorName: string;
  displayWord: string;
  isValid: boolean;
  isOffensive: boolean;
  isTimeout: boolean;
  resultCode: string;
  scoreDelta: number;
  createdAt: string;
}

export interface MatchScoreEventSnapshot {
  id: string;
  userId: string;
  delta: number;
  scoreAfter: number;
  reason: string;
  createdAt: string;
}

export interface MatchSnapshot {
  id: string;
  roomId: string;
  roomCode: string;
  status: "active" | "completed" | "cancelled";
  wordTarget: number;
  successfulWordCount: number;
  turnTimerSeconds: number;
  minWordLength: number;
  showHistory: boolean;
  startingWord: string;
  currentWord: string;
  requiredLetter: string;
  currentTurnUserId: string;
  turnSeq: number;
  version: number;
  turnDeadlineAt: string | null;
  turnRemainingMs: number;
  winnerId: string | null;
  isDraw: boolean;
  endedReason: string | null;
  dictionaryVersion: string;
  players: MatchPlayerSnapshot[];
  rankings: RankedPlayer[];
  moves: MatchMoveSnapshot[];
  scoreEvents: MatchScoreEventSnapshot[];
  isMyTurn: boolean;
}

export async function logMatchEvent(
  conn: PoolConnection,
  matchId: string,
  eventType: string,
  actorId: string | null,
  payload?: Record<string, unknown>
): Promise<void> {
  await conn.execute(
    `INSERT INTO match_events (id, match_id, event_type, actor_id, payload_json)
     VALUES (?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      matchId,
      eventType,
      actorId,
      payload ? JSON.stringify(payload) : null,
    ]
  );
}

/**
 * Finalizes an active match when successful_word_count reaches word_target.
 * Calculates tie-broken rankings from trusted server rows and updates user profiles once.
 */
export async function finalizeMatchTargetReached(
  conn: PoolConnection,
  matchId: string,
  roomId: string
): Promise<void> {
  const [playerRows] = await conn.execute<RowDataPacket[]>(
    `SELECT mp.user_id, mp.turn_order, mp.score, mp.valid_words,
            mp.invalid_penalties, mp.offensive_penalties, mp.timeouts,
            p.display_name
     FROM match_players mp
     INNER JOIN profiles p ON p.user_id = mp.user_id
     WHERE mp.match_id = ?
     ORDER BY mp.turn_order ASC
     FOR UPDATE`,
    [matchId]
  );

  const summary = rankPlayers(
    playerRows.map((p) => ({
      userId: p.user_id as string,
      displayName: p.display_name as string,
      turnOrder: Number(p.turn_order),
      score: Number(p.score),
      validWords: Number(p.valid_words),
      invalidPenalties: Number(p.invalid_penalties),
      offensivePenalties: Number(p.offensive_penalties),
      timeouts: Number(p.timeouts),
    }))
  );

  await conn.execute(
    `UPDATE matches
     SET status = 'completed',
         winner_id = ?,
         is_draw = ?,
         ended_reason = 'target_reached',
         turn_deadline_at = NULL,
         completed_at = NOW(3),
         version = version + 1
     WHERE id = ?`,
    [summary.winnerUserId, summary.isDraw ? 1 : 0, matchId]
  );

  await conn.execute(
    `UPDATE game_rooms SET status = 'closed', version = version + 1 WHERE id = ?`,
    [roomId]
  );

  for (const r of summary.players) {
    await conn.execute(
      `UPDATE match_players
       SET final_rank = ?, result = ?
       WHERE match_id = ? AND user_id = ?`,
      [r.finalRank, r.result, matchId, r.userId]
    );

    // Update profile aggregate stats cleanly (note: highest_score tracks best achieved score)
    await conn.execute(
      `UPDATE profiles
       SET total_matches = total_matches + 1,
           total_wins = total_wins + ?,
           total_losses = total_losses + ?,
           total_draws = total_draws + ?,
           highest_score = CASE
             WHEN total_matches = 0 THEN ?
             ELSE GREATEST(highest_score, ?)
           END
       WHERE user_id = ?`,
      [
        r.result === "win" ? 1 : 0,
        r.result === "loss" ? 1 : 0,
        r.result === "draw" ? 1 : 0,
        r.score,
        r.score,
        r.userId,
      ]
    );
  }

  await logMatchEvent(conn, matchId, "match_completed", null, {
    winnerUserId: summary.winnerUserId,
    isDraw: summary.isDraw,
    reason: "target_reached",
  });
}

/**
 * Shared atomic timeout resolution.
 * Safe to invoke from any read/stream/submit/timeout call — row lock + DB clock ensure
 * an expired turn is penalized -0.5 AT MOST ONCE.
 */
export async function applyTimeoutIfExpiredTx(
  conn: PoolConnection,
  matchRow: RowDataPacket
): Promise<boolean> {
  if (matchRow.status !== "active") return false;
  if (!matchRow.turn_deadline_at || !Boolean(matchRow.is_turn_expired)) return false;

  const matchId = matchRow.id as string;
  const turnUserId = matchRow.current_turn_user_id as string;
  const turnSeq = Number(matchRow.turn_seq);
  const timerSec = Number(matchRow.turn_timer_seconds);

  const [players] = await conn.execute<RowDataPacket[]>(
    `SELECT user_id, turn_order, score, timeouts
     FROM match_players
     WHERE match_id = ?
     ORDER BY turn_order ASC
     FOR UPDATE`,
    [matchId]
  );

  const activeIdx = players.findIndex((p) => p.user_id === turnUserId);
  if (activeIdx === -1) return false;

  const activePlayer = players[activeIdx];
  const nextPlayer = players[(activeIdx + 1) % players.length];
  const newScore = applyScoreDelta(Number(activePlayer.score), SCORE_RULES.TIMEOUT);
  const moveId = crypto.randomUUID();

  await conn.execute(
    `INSERT INTO match_moves (
      id, match_id, turn_seq, user_id, submitted_word_normalized,
      display_word, is_valid, is_offensive, is_timeout, result_code, score_delta
    ) VALUES (?, ?, ?, ?, NULL, 'Time expired', FALSE, FALSE, TRUE, 'TIMEOUT', ?)`,
    [moveId, matchId, turnSeq, turnUserId, SCORE_RULES.TIMEOUT]
  );

  await conn.execute(
    `INSERT INTO match_score_events (id, match_id, move_id, user_id, delta, score_after, reason)
     VALUES (?, ?, ?, ?, ?, ?, 'timeout')`,
    [crypto.randomUUID(), matchId, moveId, turnUserId, SCORE_RULES.TIMEOUT, newScore]
  );

  await conn.execute(
    `UPDATE match_players
     SET score = ?, streak = 0, timeouts = timeouts + 1
     WHERE match_id = ? AND user_id = ?`,
    [newScore, matchId, turnUserId]
  );

  await conn.execute(
    `UPDATE matches
     SET current_turn_user_id = ?,
         turn_seq = turn_seq + 1,
         version = version + 1,
         turn_deadline_at = CASE WHEN ? > 0 THEN NOW(3) + INTERVAL ? SECOND ELSE NULL END
     WHERE id = ?`,
    [nextPlayer.user_id, timerSec, timerSec, matchId]
  );

  await logMatchEvent(conn, matchId, "turn_timeout", turnUserId, {
    turnSeq,
    penalty: SCORE_RULES.TIMEOUT,
    nextTurnUserId: nextPlayer.user_id,
  });

  return true;
}

export async function resolveExpiredTurnIfNeeded(
  pool: Pool,
  matchIdOrCode: string
): Promise<boolean> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT *, (turn_deadline_at IS NOT NULL AND turn_deadline_at <= NOW(3)) AS is_turn_expired
       FROM matches
       WHERE id = ? OR room_code = ?
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [matchIdOrCode, matchIdOrCode.toUpperCase()]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return false;
    }
    const applied = await applyTimeoutIfExpiredTx(conn, rows[0]);
    await conn.commit();
    return applied;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function getMatchSnapshot(
  pool: Pool,
  matchIdOrCode: string,
  viewerUserId: string
): Promise<MatchSnapshot | null> {
  const [matchRows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      m.*,
      GREATEST(0, COALESCE(TIMESTAMPDIFF(MICROSECOND, NOW(3), m.turn_deadline_at) DIV 1000, 0)) AS turn_remaining_ms
     FROM matches m
     WHERE m.id = ? OR m.room_code = ?
     ORDER BY m.created_at DESC
     LIMIT 1`,
    [matchIdOrCode, matchIdOrCode.toUpperCase()]
  );

  if (matchRows.length === 0) return null;
  const m = matchRows[0];

  const [playerRows] = await pool.execute<RowDataPacket[]>(
    `SELECT mp.*, p.uid, p.display_name, p.avatar_url
     FROM match_players mp
     INNER JOIN profiles p ON p.user_id = mp.user_id
     WHERE mp.match_id = ?
     ORDER BY mp.turn_order ASC`,
    [m.id]
  );

  const isParticipant = playerRows.some((p) => p.user_id === viewerUserId);
  if (!isParticipant) return null;

  const [moveRows] = await pool.execute<RowDataPacket[]>(
    `SELECT mm.id, mm.turn_seq, mm.user_id, mm.display_word,
            mm.is_valid, mm.is_offensive, mm.is_timeout,
            mm.result_code, mm.score_delta, mm.created_at,
            p.display_name AS author_name
     FROM match_moves mm
     INNER JOIN profiles p ON p.user_id = mm.user_id
     WHERE mm.match_id = ?
     ORDER BY mm.turn_seq ASC`,
    [m.id]
  );

  const [scoreEventRows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, user_id, delta, score_after, reason, created_at
     FROM match_score_events
     WHERE match_id = ?
     ORDER BY created_at DESC
     LIMIT 60`,
    [m.id]
  );

  const players: MatchPlayerSnapshot[] = playerRows.map((p) => ({
    userId: p.user_id,
    uid: p.uid,
    displayName: p.display_name,
    avatarUrl: p.avatar_url ?? null,
    turnOrder: Number(p.turn_order),
    score: Number(p.score),
    validWords: Number(p.valid_words),
    invalidPenalties: Number(p.invalid_penalties),
    offensivePenalties: Number(p.offensive_penalties),
    timeouts: Number(p.timeouts),
    streak: Number(p.streak),
    finalRank: p.final_rank === null ? null : Number(p.final_rank),
    result: p.result,
  }));

  const rankingSummary = rankPlayers(players);

  // Offensive words are always masked to "Removed word" even if read from DB
  const moves: MatchMoveSnapshot[] = moveRows.map((mv) => ({
    id: mv.id,
    turnSeq: Number(mv.turn_seq),
    userId: mv.user_id,
    authorName: mv.author_name,
    displayWord: mv.is_offensive ? REMOVED_WORD_LABEL : mv.display_word,
    isValid: Boolean(mv.is_valid),
    isOffensive: Boolean(mv.is_offensive),
    isTimeout: Boolean(mv.is_timeout),
    resultCode: mv.result_code,
    scoreDelta: Number(mv.score_delta),
    createdAt: new Date(mv.created_at).toISOString(),
  }));

  const showHistory = m.show_history === undefined ? true : Boolean(m.show_history);
  // While active with history hidden, only expose the latest move for feedback;
  // full history is always available on completed matches.
  const visibleMoves =
    m.status === "active" && !showHistory ? moves.slice(-1) : moves;

  return {
    id: m.id,
    roomId: m.room_id,
    roomCode: m.room_code,
    status: m.status,
    wordTarget: Number(m.word_target),
    successfulWordCount: Number(m.successful_word_count),
    turnTimerSeconds: Number(m.turn_timer_seconds),
    minWordLength: Number(m.min_word_length),
    showHistory,
    startingWord: m.starting_word,
    currentWord: m.current_word,
    requiredLetter: m.required_letter,
    currentTurnUserId: m.current_turn_user_id,
    turnSeq: Number(m.turn_seq),
    version: Number(m.version),
    turnDeadlineAt: m.turn_deadline_at
      ? new Date(m.turn_deadline_at).toISOString()
      : null,
    turnRemainingMs: Number(m.turn_remaining_ms ?? 0),
    winnerId: m.winner_id ?? null,
    isDraw: Boolean(m.is_draw),
    endedReason: m.ended_reason ?? null,
    dictionaryVersion: m.dictionary_version,
    players,
    rankings: rankingSummary.players,
    moves: visibleMoves,
    scoreEvents: scoreEventRows.map((ev) => ({
      id: ev.id,
      userId: ev.user_id,
      delta: Number(ev.delta),
      scoreAfter: Number(ev.score_after),
      reason: ev.reason,
      createdAt: new Date(ev.created_at).toISOString(),
    })),
    isMyTurn: m.status === "active" && m.current_turn_user_id === viewerUserId,
  };
}
