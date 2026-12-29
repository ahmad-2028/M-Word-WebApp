import { NextResponse, type NextRequest } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getDbPool } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/admin";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;

  const pool = getDbPool();

  const [reportRows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      ur.id, ur.reason, ur.details, ur.status, ur.resolution_note,
      ur.created_at, ur.resolved_at, ur.match_id,
      tp.user_id AS target_id, tp.uid AS target_uid, tp.display_name AS target_name,
      rp.uid AS reporter_uid, rp.display_name AS reporter_name
    FROM user_reports ur
    INNER JOIN profiles tp ON tp.user_id = ur.reported_user_id
    LEFT JOIN profiles rp ON rp.user_id = ur.reporter_id
    ORDER BY ur.status = 'open' DESC, ur.created_at DESC
    LIMIT 60`
  );

  // Pull suspicious match events (offensive blocks & repeated invalid attempts)
  const [activityRows] = await pool.execute<RowDataPacket[]>(
    `SELECT
      me.id, me.match_id, me.event_type, me.payload_json, me.created_at,
      p.uid AS actor_uid, p.display_name AS actor_name
    FROM match_events me
    LEFT JOIN profiles p ON p.user_id = me.actor_id
    WHERE me.event_type IN ('offensive_blocked', 'turn_timeout')
    ORDER BY me.created_at DESC
    LIMIT 40`
  );

  return NextResponse.json(
    {
      reports: reportRows.map((r) => ({
        id: r.id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        resolutionNote: r.resolution_note,
        matchId: r.match_id,
        targetId: r.target_id,
        targetUid: r.target_uid,
        targetName: r.target_name,
        reporterUid: r.reporter_uid ?? null,
        reporterName: r.reporter_name ?? "Anonymous",
        createdAt: new Date(r.created_at).toISOString(),
        resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
      })),
      suspiciousActivity: activityRows.map((ev) => ({
        id: ev.id,
        matchId: ev.match_id,
        eventType: ev.event_type,
        actorUid: ev.actor_uid ?? null,
        actorName: ev.actor_name ?? "Player",
        payload:
          typeof ev.payload_json === "string"
            ? JSON.parse(ev.payload_json)
            : ev.payload_json,
        createdAt: new Date(ev.created_at).toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
