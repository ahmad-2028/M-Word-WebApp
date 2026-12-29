import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RowDataPacket } from "mysql2/promise";
import {
  applyScoreDelta,
  REMOVED_WORD_LABEL,
  validateMove,
} from "@/core/game-engine";
import { getDbPool, isDuplicateEntryError } from "@/lib/server/db";
import { getActiveCustomModerationWords } from "@/lib/server/admin";
import { getServerDictionary } from "@/lib/server/dictionary";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import {
  applyTimeoutIfExpiredTx,
  finalizeMatchTargetReached,
  getMatchSnapshot,
  logMatchEvent,
} from "@/lib/server/matches";

const submitMoveSchema = z
  .object({
    word: z.string().max(80, "Word is too long."),
    expectedSeq: z.number().int().positive("Invalid turn sequence."),
  })
  .strict();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Please sign in with Google to play online.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = submitMoveSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "VALIDATION_FAILED", "Invalid move submission.", parsed.error.flatten());
  }

  const { id } = await context.params;
  const me = session.profile.userId;
  const pool = getDbPool();
  const dictionary = getServerDictionary();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // Lock match row atomically — prevents concurrent double-submissions and race conditions
    const [matchRows] = await conn.execute<RowDataPacket[]>(
      `SELECT *, (turn_deadline_at IS NOT NULL AND turn_deadline_at <= NOW(3)) AS is_turn_expired
       FROM matches
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [id]
    );

    if (matchRows.length === 0) {
      await conn.rollback();
      return apiError(404, "MATCH_NOT_FOUND", "Match not found.");
    }

    const match = matchRows[0];
    if (match.status !== "active") {
      await conn.rollback();
      return apiError(409, "MATCH_FINISHED", "This match has already ended.");
    }

    const [players] = await conn.execute<RowDataPacket[]>(
      `SELECT user_id, turn_order, score, streak, valid_words,
              invalid_penalties, offensive_penalties, timeouts
       FROM match_players
       WHERE match_id = ?
       ORDER BY turn_order ASC
       FOR UPDATE`,
      [match.id]
    );

    const activeIdx = players.findIndex((p) => p.user_id === me);
    if (activeIdx === -1) {
      await conn.rollback();
      return apiError(403, "NOT_A_PARTICIPANT", "You are not a player in this match.");
    }

    // Anti-cheat: reject expired turn and apply timeout penalty instead of accepting word
    if (Boolean(match.is_turn_expired)) {
      await applyTimeoutIfExpiredTx(conn, match);
      await conn.commit();
      const snap = await getMatchSnapshot(pool, match.id, me);
      return NextResponse.json(
        {
          error: {
            code: "TIME_EXPIRED",
            message: "Time expired! Penalty: -0.5 pts. Turn advanced.",
          },
          match: snap,
        },
        { status: 409 }
      );
    }

    // Anti-cheat: validate turn ownership
    if (match.current_turn_user_id !== me) {
      await conn.rollback();
      return apiError(403, "NOT_YOUR_TURN", "Wait for your turn before submitting a word.");
    }

    // Anti-cheat: prevent duplicate/stale submissions on the same turn sequence
    const currentSeq = Number(match.turn_seq);
    if (currentSeq !== parsed.data.expectedSeq) {
      await conn.rollback();
      return apiError(
        409,
        "DUPLICATE_SUBMISSION",
        "This turn has already been processed."
      );
    }

    // Load previously accepted words + starting word
    const [usedRows] = await conn.execute<RowDataPacket[]>(
      `SELECT submitted_word_normalized
       FROM match_moves
       WHERE match_id = ? AND is_valid = TRUE AND submitted_word_normalized IS NOT NULL`,
      [match.id]
    );
    const usedWords = new Set<string>([String(match.starting_word).toLowerCase()]);
    for (const row of usedRows) {
      usedWords.add(String(row.submitted_word_normalized).toLowerCase());
    }

    // Validate through the EXACT shared pure game engine + live admin moderation terms
    const extraOffensiveWords = await getActiveCustomModerationWords();
    const outcome = validateMove({
      rawWord: parsed.data.word,
      requiredLetter: String(match.required_letter),
      usedWords,
      minWordLength: Math.max(2, Number(match.min_word_length)),
      dictionary,
      extraOffensiveWords,
    });

    const activePlayer = players[activeIdx];
    const nextPlayer = players[(activeIdx + 1) % players.length];
    const newScore = applyScoreDelta(Number(activePlayer.score), outcome.scoreDelta);
    const newValidCount =
      Number(match.successful_word_count) + (outcome.incrementsWordCount ? 1 : 0);
    const timerSec = Number(match.turn_timer_seconds);
    const moveId = crypto.randomUUID();

    // Never expose raw offensive text publicly — store "Removed word" in display_word
    const storedDisplayWord = outcome.isOffensive
      ? REMOVED_WORD_LABEL
      : outcome.displayWord;
    const storedNormalized = outcome.isOffensive
      ? null
      : outcome.normalizedWord.slice(0, 64);

    await conn.execute(
      `INSERT INTO match_moves (
        id, match_id, turn_seq, user_id, submitted_word_normalized,
        display_word, is_valid, is_offensive, is_timeout, result_code, score_delta
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?, ?)`,
      [
        moveId,
        match.id,
        currentSeq,
        me,
        storedNormalized,
        storedDisplayWord,
        outcome.isValid ? 1 : 0,
        outcome.isOffensive ? 1 : 0,
        outcome.code,
        outcome.scoreDelta,
      ]
    );

    await conn.execute(
      `INSERT INTO match_score_events (
        id, match_id, move_id, user_id, delta, score_after, reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        match.id,
        moveId,
        me,
        outcome.scoreDelta,
        newScore,
        outcome.scoreReason,
      ]
    );

    await conn.execute(
      `UPDATE match_players
       SET score = ?,
           streak = ?,
           valid_words = valid_words + ?,
           words_submitted = words_submitted + 1,
           invalid_penalties = invalid_penalties + ?,
           offensive_penalties = offensive_penalties + ?
       WHERE match_id = ? AND user_id = ?`,
      [
        newScore,
        outcome.isValid ? Number(activePlayer.streak) + 1 : 0,
        outcome.isValid ? 1 : 0,
        !outcome.isValid && !outcome.isOffensive ? 1 : 0,
        outcome.isOffensive ? 1 : 0,
        match.id,
        me,
      ]
    );

    await conn.execute(
      `UPDATE matches
       SET current_word = ?,
           required_letter = ?,
           successful_word_count = ?,
           current_turn_user_id = ?,
           turn_seq = turn_seq + 1,
           version = version + 1,
           turn_deadline_at = CASE WHEN ? > 0 THEN NOW(3) + INTERVAL ? SECOND ELSE NULL END
       WHERE id = ?`,
      [
        outcome.isValid ? outcome.displayWord : match.current_word,
        outcome.nextRequiredLetter,
        newValidCount,
        nextPlayer.user_id,
        timerSec,
        timerSec,
        match.id,
      ]
    );

    await logMatchEvent(
      conn,
      match.id,
      outcome.isOffensive
        ? "offensive_blocked"
        : outcome.isValid
          ? "move_accepted"
          : "move_rejected",
      me,
      {
        turnSeq: currentSeq,
        code: outcome.code,
        delta: outcome.scoreDelta,
        word: outcome.isOffensive ? REMOVED_WORD_LABEL : outcome.displayWord,
      }
    );

    // Check if the successful-word target has been reached!
    if (newValidCount >= Number(match.word_target)) {
      await finalizeMatchTargetReached(conn, match.id, match.room_id);
    }

    await conn.commit();

    const snapshot = await getMatchSnapshot(pool, match.id, me);
    return NextResponse.json({
      outcome: {
        isValid: outcome.isValid,
        isOffensive: outcome.isOffensive,
        code: outcome.code,
        scoreDelta: outcome.scoreDelta,
        displayWord: storedDisplayWord,
        title: outcome.title,
        detail: outcome.detail,
        nextRequiredLetter: outcome.nextRequiredLetter,
      },
      match: snapshot,
    });
  } catch (err) {
    await conn.rollback();
    if (isDuplicateEntryError(err)) {
      return apiError(409, "DUPLICATE_SUBMISSION", "This turn was already submitted.");
    }
    console.error("[matches/moves] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not process move.");
  } finally {
    conn.release();
  }
}
