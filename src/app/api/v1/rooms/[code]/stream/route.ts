import type { NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError } from "@/lib/server/security";
import {
  finalizeCountdownIfReady,
  getRoomSnapshot,
} from "@/lib/server/rooms";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const { code } = await context.params;
  const cleaned = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
    return apiError(400, "INVALID_CODE", "Room code must be 6 letters or numbers.");
  }

  const userId = session.profile.userId;
  const pool = getDbPool();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let lastVersion = -1;
      let lastStatus = "";
      let closed = false;

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      // Update member heartbeat on stream connect
      pool
        .execute(
          `UPDATE room_players rp
           INNER JOIN game_rooms r ON r.id = rp.room_id
           SET rp.connection_state = 'connected', rp.last_seen_at = NOW(3)
           WHERE r.code = ? AND rp.user_id = ? AND rp.left_at IS NULL`,
          [cleaned, userId]
        )
        .catch(() => {});

      const pushIfChanged = async () => {
        if (closed) return;
        try {
          await finalizeCountdownIfReady(pool, cleaned);
          const snap = await getRoomSnapshot(pool, cleaned, userId);
          if (!snap) {
            sendEvent("closed", { reason: "not_found" });
            closed = true;
            controller.close();
            return;
          }
          if (snap.version !== lastVersion || snap.status !== lastStatus) {
            lastVersion = snap.version;
            lastStatus = snap.status;
            sendEvent("room", snap);
            if (snap.status === "starting") {
              sendEvent("countdown", {
                countdownEndsAt: snap.countdownEndsAt,
                countdownRemainingMs: snap.countdownRemainingMs,
              });
            }
            if (snap.status === "playing" && snap.activeMatchId) {
              sendEvent("match_start", {
                matchId: snap.activeMatchId,
                startingWord: snap.startingWord,
                turnOrder: snap.turnOrder,
              });
            }
          } else {
            // Keepalive ping
            sendEvent("ping", { t: Date.now() });
          }
        } catch {
          // Transient error — retry on next tick
        }
      };

      await pushIfChanged();

      const interval = setInterval(() => {
        void pushIfChanged();
      }, 1000);

      // Mark player disconnected if stream drops unexpectedly
      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(interval);
        pool
          .execute(
            `UPDATE room_players rp
             INNER JOIN game_rooms r ON r.id = rp.room_id
             SET rp.connection_state = 'disconnected', rp.last_seen_at = NOW(3)
             WHERE r.code = ? AND rp.user_id = ? AND rp.left_at IS NULL`,
            [cleaned, userId]
          )
          .catch(() => {});
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      req.signal.addEventListener("abort", cleanup);

      // Safety cap (10 minutes) — browser EventSource reconnects automatically
      setTimeout(cleanup, 10 * 60 * 1000);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
