"use client";

import { useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PwaManager() {
  const [offline, setOffline] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    const syncOnline = () => setOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);

    if (
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    ) {
      let refreshing = false;
      const onControllerChange = () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          if (reg.waiting) setWaitingWorker(reg.waiting);
          reg.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed" && navigator.serviceWorker.controller) {
                setWaitingWorker(installing);
              }
            });
          });
        })
        .catch(() => {
          // Non-fatal in environments restricting service workers
        });

      return () => {
        window.removeEventListener("online", syncOnline);
        window.removeEventListener("offline", syncOnline);
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      };
    }

    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  const applyUpdate = () => {
    waitingWorker?.postMessage({ type: "SKIP_WAITING" });
  };

  if (!offline && !waitingWorker) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[75] flex flex-col items-center gap-2 px-4">
      {offline && (
        <div
          role="status"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-[12px] border border-[var(--accent)]/60 bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] shadow-md dark:text-[var(--accent)]"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>You&apos;re offline — Local Multiplayer &amp; Bot modes stay playable.</span>
        </div>
      )}

      {waitingWorker && (
        <div
          role="status"
          className="pointer-events-auto flex items-center gap-3 rounded-[12px] border border-[var(--primary)]/40 bg-[var(--surface)] px-4 py-2.5 text-xs shadow-lg"
        >
          <span className="font-semibold text-[var(--text)]">
            A new version of M-Word is ready.
          </span>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={applyUpdate}
          >
            Update
          </Button>
        </div>
      )}
    </div>
  );
}
