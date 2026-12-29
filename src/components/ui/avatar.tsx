"use client";

import { useState } from "react";
import { AVATAR_PRESETS } from "@/lib/auth-types";
import { cn } from "@/lib/cn";

export type AvatarStatus = "online" | "playing" | "offline";

const paletteClasses = [
  "bg-[#1E2428] text-[#F5F4EF]",
  "bg-[#216E50] text-white",
  "bg-[#9A7432] text-white",
  "bg-[#9E4246] text-white",
  "bg-[#4A535B] text-white",
  "bg-[#2D5F6F] text-white",
];

const presetColorMap = new Map<string, string>(
  AVATAR_PRESETS.map((p) => [p.key, p.bg])
);

function getPaletteIndex(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 997;
  }
  return Math.abs(hash) % paletteClasses.length;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  status?: AvatarStatus;
  className?: string;
}

const sizeClasses = {
  xs: "h-7 w-7 text-[11px]",
  sm: "h-9 w-9 text-xs",
  md: "h-10.5 w-10.5 text-sm",
  lg: "h-14 w-14 text-lg",
  xl: "h-20 w-20 text-2xl",
};

const statusColor: Record<AvatarStatus, string> = {
  online: "bg-[var(--success)]",
  playing: "bg-[var(--accent)]",
  offline: "bg-[var(--text-muted)]",
};

export function Avatar({
  name,
  avatarUrl,
  size = "md",
  status,
  className,
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const presetBg = avatarUrl ? presetColorMap.get(avatarUrl) : undefined;
  const showImage = Boolean(
    avatarUrl && avatarUrl.startsWith("https://") && !imgFailed
  );
  const color = presetBg ? "text-white" : paletteClasses[getPaletteIndex(name)];

  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl!}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={cn(
            "rounded-full object-cover border border-[var(--border)] select-none",
            sizeClasses[size]
          )}
        />
      ) : (
        <span
          className={cn(
            "inline-flex items-center justify-center rounded-full font-heading font-bold select-none",
            color,
            sizeClasses[size]
          )}
          style={presetBg ? { backgroundColor: presetBg } : undefined}
          aria-hidden="true"
        >
          {getInitials(name)}
        </span>
      )}
      {status && (
        <span
          className={cn(
            "absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-[var(--surface)]",
            statusColor[status]
          )}
          aria-label={`Status: ${status}`}
        />
      )}
    </span>
  );
}
