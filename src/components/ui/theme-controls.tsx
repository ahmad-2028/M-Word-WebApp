"use client";

import { useState, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import {
  applyThemePreference,
  getResolvedSystemTheme,
  readStoredTheme,
  type ThemePreference,
} from "@/lib/theme";
import { cn } from "@/lib/cn";

function subscribeStorage(callback: () => void) {
  const handler = (e: StorageEvent) => {
    if (e.key === "color-scheme") callback();
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

function subscribeSystemTheme(callback: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

const noopSubscribe = () => () => {};

export function ThemeSegmentedControl() {
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
  const storedPref = useSyncExternalStore<ThemePreference>(
    subscribeStorage,
    readStoredTheme,
    () => "system"
  );
  const systemTheme = useSyncExternalStore<"light" | "dark">(
    subscribeSystemTheme,
    getResolvedSystemTheme,
    () => "light"
  );
  const [localPref, setLocalPref] = useState<ThemePreference | null>(null);
  const pref = localPref ?? storedPref;

  const handleSelect = (next: ThemePreference) => {
    setLocalPref(next);
    applyThemePreference(next);
  };

  const options: {
    value: ThemePreference;
    label: string;
    detail: string;
    Icon: typeof Monitor;
  }[] = [
    {
      value: "system",
      label: "System",
      detail: mounted ? `Currently ${systemTheme}` : "Match device",
      Icon: Monitor,
    },
    { value: "light", label: "Light", detail: "Daylight paper", Icon: Sun },
    { value: "dark", label: "Dark", detail: "Slate ink", Icon: Moon },
  ];

  return (
    <div
      role="radiogroup"
      aria-label="Color theme preference"
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
    >
      {options.map(({ value, label, detail, Icon }) => {
        const active = pref === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => handleSelect(value)}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-[12px] border px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 ease-out",
              active
                ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
            )}
          >
            <span
              className={cn(
                "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]",
                active
                  ? "bg-[var(--primary)] text-[var(--primary-ink)]"
                  : "bg-[var(--surface-subtle)] text-[var(--text-body)]"
              )}
            >
              <Icon className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight text-[var(--text)]">
                {label}
              </span>
              <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                {detail}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
