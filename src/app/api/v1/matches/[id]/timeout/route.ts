import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError, verifyCsrfOrigin } from "@/lib/server/security";
import {
  applyTimeoutIfExpiredTx,
  getMatchSnapshot,
} from "@/lib/server/matches";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return apiError(403, "INVALID_ORIGIN", "Cross-site request rejected.");
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const { id } = await context.params;
  const me = session.profile.userId;
  const pool = getDbPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT *, (turn_deadline_at IS NOT NULL AND turn_deadline_at <= NOW(3)) AS is_turn_expired
       FROM matches
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [id]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return apiError(404, "MATCH_NOT_FOUND", "Match not found.");
    }

    const applied = await applyTimeoutIfExpiredTx(conn, rows[0]);
    await conn.commit();

    const snapshot = await getMatchSnapshot(pool, id, me);
    return NextResponse.json({ ok: true, applied, match: snapshot });
  } catch (err) {
    await conn.rollback();
    console.error("[matches/timeout] error:", err);
    return apiError(500, "INTERNAL_ERROR", "Could not resolve turn timeout.");
  } finally {
    conn.release();
  }
}
