import type { NextRequest } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getSessionFromRequest } from "@/lib/server/session";
import { apiError } from "@/lib/server/security";
import {
  getMatchSnapshot,
  resolveExpiredTurnIfNeeded,
} from "@/lib/server/matches";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return apiError(401, "UNAUTHORIZED", "Authentication required.");
  }

  const { id } = await context.params;
  const userId = session.profile.userId;
  const pool = getDbPool();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let lastVersion = -1;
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

      const pushIfChanged = async () => {
        if (closed) return;
        try {
          await resolveExpiredTurnIfNeeded(pool, id);
          const snap = await getMatchSnapshot(pool, id, userId);
          if (!snap) {
            sendEvent("error", { reason: "not_found" });
            closed = true;
            controller.close();
            return;
          }
          if (snap.version !== lastVersion) {
            lastVersion = snap.version;
            sendEvent("match", snap);
            if (snap.status === "completed") {
              sendEvent("match_completed", {
                winnerId: snap.winnerId,
                isDraw: snap.isDraw,
                rankings: snap.rankings,
              });
            }
          } else {
            sendEvent("ping", { t: Date.now() });
          }
        } catch {
          // Retry next interval
        }
      };

      await pushIfChanged();
      const interval = setInterval(() => {
        void pushIfChanged();
      }, 900);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(interval);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      req.signal.addEventListener("abort", cleanup);
      setTimeout(cleanup, 15 * 60 * 1000);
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
