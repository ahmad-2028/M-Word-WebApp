"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  Ban,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Flag,
  Gamepad2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/cn";

type AdminTab = "overview" | "users" | "games" | "moderation" | "reports" | "audit";

interface AdminStats {
  totalUsers: number;
  onlineUsers: number;
  offlineUsers: number;
  suspendedUsers: number;
  activeMatches: number;
  totalMatches: number;
  matchesToday: number;
  totalRooms: number;
  activeRooms: number;
  openReports: number;
  customModerationWords: number;
}

interface AuditEntry {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  details: Record<string, unknown> | null;
  adminName: string;
  adminUid: string | null;
  createdAt: string;
}

interface AdminUserRow {
  userId: string;
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: string;
  accountStatus: "active" | "suspended" | "banned" | "deleted";
  presenceStatus: "online" | "offline";
  registeredAt: string;
  stats: {
    totalMatches: number;
    totalWins: number;
    totalLosses: number;
    totalDraws: number;
    highestScore: number;
  };
}

interface AdminGameRow {
  roomId: string;
  roomCode: string;
  roomName: string;
  hostName: string;
  roomStatus: string;
  matchStatus: string | null;
  successfulWordCount: number;
  wordTarget: number;
  maxPlayers: number;
  playerCount: number;
  currentWord: string | null;
  requiredLetter: string | null;
  players: { displayName: string; uid: string }[];
}

interface ModerationWordRow {
  word: string;
  category: string;
  addedByName: string;
  createdAt: string;
}

interface AdminReportRow {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  resolutionNote: string | null;
  targetId: string;
  targetUid: string;
  targetName: string;
  reporterName: string;
  createdAt: string;
}

interface SuspiciousRow {
  id: string;
  matchId: string;
  eventType: string;
  actorName: string;
  actorUid: string | null;
  createdAt: string;
}

function fmtDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function AdminDashboardPage() {
  const { notify } = useToast();
  const { profile, loading: authLoading } = useAuth();
  const isAdmin = profile?.role === "admin";

  const [tab, setTab] = useState<AdminTab>("overview");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [games, setGames] = useState<AdminGameRow[]>([]);
  const [customWords, setCustomWords] = useState<ModerationWordRow[]>([]);
  const [builtInCount, setBuiltInCount] = useState(0);
  const [wordDraft, setWordDraft] = useState("");
  const [wordCategory, setWordCategory] = useState<"offensive" | "adult" | "abusive" | "custom">("offensive");
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [suspicious, setSuspicious] = useState<SuspiciousRow[]>([]);
  const [suspendTarget, setSuspendTarget] = useState<AdminUserRow | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [usernameTarget, setUsernameTarget] = useState<AdminUserRow | null>(null);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/v1/admin/overview", { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return;
    const data = (await res.json()) as { stats: AdminStats; auditLogs: AuditEntry[] };
    setStats(data.stats);
    setAuditLogs(data.auditLogs ?? []);
  }, []);

  const loadUsers = useCallback(async (q = "") => {
    const url = q.trim()
      ? `/api/v1/admin/users?q=${encodeURIComponent(q.trim())}`
      : "/api/v1/admin/users";
    const res = await fetch(url, { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return;
    const data = (await res.json()) as { users: AdminUserRow[] };
    setUsers(data.users ?? []);
  }, []);

  const loadGames = useCallback(async () => {
    const res = await fetch("/api/v1/admin/games", { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return;
    const data = (await res.json()) as { games: AdminGameRow[] };
    setGames(data.games ?? []);
  }, []);

  const loadModeration = useCallback(async () => {
    const res = await fetch("/api/v1/admin/moderation/words", { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return;
    const data = (await res.json()) as { customWords: ModerationWordRow[]; builtInCount: number };
    setCustomWords(data.customWords ?? []);
    setBuiltInCount(data.builtInCount ?? 0);
  }, []);

  const loadReports = useCallback(async () => {
    const res = await fetch("/api/v1/admin/reports", { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return;
    const data = (await res.json()) as { reports: AdminReportRow[]; suspiciousActivity: SuspiciousRow[] };
    setReports(data.reports ?? []);
    setSuspicious(data.suspiciousActivity ?? []);
  }, []);

  const refreshAll = useCallback(() => {
    void loadOverview();
    void loadUsers(userQuery);
    void loadGames();
    void loadModeration();
    void loadReports();
  }, [loadGames, loadModeration, loadOverview, loadReports, loadUsers, userQuery]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    Promise.all([
      fetch("/api/v1/admin/overview", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/v1/admin/users", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/v1/admin/games", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/v1/admin/moderation/words", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/v1/admin/reports", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)),
    ]).then(([ov, us, gm, mod, rep]) => {
      if (!active) return;
      if (ov) {
        setStats(ov.stats);
        setAuditLogs(ov.auditLogs ?? []);
      }
      if (us) setUsers(us.users ?? []);
      if (gm) setGames(gm.games ?? []);
      if (mod) {
        setCustomWords(mod.customWords ?? []);
        setBuiltInCount(mod.builtInCount ?? 0);
      }
      if (rep) {
        setReports(rep.reports ?? []);
        setSuspicious(rep.suspiciousActivity ?? []);
      }
    });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  if (authLoading) {
    return (
      <AppShell>
        <div className="h-64 animate-pulse rounded-[16px] bg-[var(--surface-subtle)]" />
      </AppShell>
    );
  }

  if (!profile || !isAdmin) {
    return (
      <AppShell maxWidthClass="max-w-3xl">
        <PageHeader
          eyebrow="Access Control"
          title="Super Admin access required"
          description="Only server-verified Super Admin accounts can view or operate this console."
        />
        <Card>
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
            title="Restricted area"
            description="Authorization is enforced strictly on every backend API route using your server-side account role."
          />
        </Card>
      </AppShell>
    );
  }

  const handleChangeUsername = async () => {
    if (!usernameTarget) return;
    const cleaned = usernameDraft.trim().toLowerCase().replace(/^@/, "");
    if (!/^[a-z0-9_]{3,24}$/.test(cleaned)) {
      setUsernameError("Use 3–24 lowercase letters, numbers, or underscores.");
      return;
    }
    setBusy(true);
    setUsernameError("");
    try {
      const res = await fetch(`/api/v1/admin/users/${usernameTarget.userId}/username`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ username: cleaned }),
      });
      const json = (await res.json()) as { username?: string; error?: { message?: string } };
      if (!res.ok) {
        setUsernameError(json.error?.message || "Could not update username.");
        return;
      }
      notify({
        title: `Updated username to @${json.username}`,
        description: `Recorded in the admin audit log for ${usernameTarget.displayName}.`,
        tone: "success",
      });
      setUsernameTarget(null);
      setUsernameDraft("");
      refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserStatus = async (user: AdminUserRow, nextStatus: "active" | "suspended", reason?: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/admin/users/${user.userId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status: nextStatus, reason }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        notify({ title: "Action failed", description: json.error?.message, tone: "danger" });
        return;
      }
      notify({
        title: nextStatus === "suspended" ? `Suspended ${user.displayName}` : `Reactivated ${user.displayName}`,
        description: "Action recorded in the admin audit log.",
        tone: "success",
      });
      setSuspendTarget(null);
      setSuspendReason("");
      refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handleAddWord = async (e: FormEvent) => {
    e.preventDefault();
    if (!wordDraft.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/v1/admin/moderation/words", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ word: wordDraft.trim(), category: wordCategory }),
      });
      const json = (await res.json()) as { word?: string; error?: { message?: string } };
      if (!res.ok) {
        notify({ title: "Could not add term", description: json.error?.message, tone: "danger" });
        return;
      }
      setWordDraft("");
      notify({
        title: `Added "${json.word}" to moderation filter`,
        description: "Enforced immediately across all online matches.",
        tone: "success",
      });
      refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveWord = async (word: string) => {
    const res = await fetch(`/api/v1/admin/moderation/words/${encodeURIComponent(word)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      notify({ title: `Removed "${word}"`, tone: "info" });
      refreshAll();
    }
  };

  const handleResolveReport = async (id: string, status: "resolved" | "dismissed") => {
    const res = await fetch(`/api/v1/admin/reports/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      notify({ title: `Report marked ${status}`, tone: "success" });
      refreshAll();
    }
  };

  const TABS: { id: AdminTab; label: string; Icon: typeof Activity }[] = [
    { id: "overview", label: "Overview", Icon: Activity },
    { id: "users", label: "Users", Icon: Users },
    { id: "games", label: "Live Games", Icon: Gamepad2 },
    { id: "moderation", label: "Moderation", Icon: ShieldAlert },
    { id: "reports", label: `Reports${stats?.openReports ? ` (${stats.openReports})` : ""}`, Icon: Flag },
    { id: "audit", label: "Audit Log", Icon: ClipboardList },
  ];

  return (
    <AppShell>
      <PageHeader
        eyebrow="Super Admin Console"
        title="Platform Operations"
        description="Live statistics, account moderation, game monitoring, offensive-word filter management, and audit logs."
        actions={
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={refreshAll}
          >
            Refresh
          </Button>
        }
      />

      <div
        role="tablist"
        aria-label="Admin sections"
        className="mb-6 flex gap-1.5 overflow-x-auto rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-1.5"
      >
        {TABS.map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-[10px] px-3.5 py-2 text-sm font-semibold transition-colors",
                active
                  ? "bg-[var(--primary)] text-[var(--primary-ink)]"
                  : "text-[var(--text-body)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Overview */}
      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[
              { label: "Total Registered Users", value: stats?.totalUsers ?? "—", tone: "text-[var(--text)]" },
              { label: "Online Users", value: stats?.onlineUsers ?? "—", tone: "text-[var(--success)]" },
              { label: "Offline Users", value: stats?.offlineUsers ?? "—", tone: "text-[var(--text-muted)]" },
              { label: "Active Matches", value: stats?.activeMatches ?? "—", tone: "text-[var(--primary)]" },
              { label: "Total Matches Played", value: stats?.totalMatches ?? "—", tone: "text-[var(--text)]" },
              { label: "Matches Played Today", value: stats?.matchesToday ?? "—", tone: "text-[var(--text)]" },
              { label: "Total Rooms Created", value: stats?.totalRooms ?? "—", tone: "text-[var(--text)]" },
              { label: "Open Reports", value: stats?.openReports ?? "—", tone: stats?.openReports ? "text-[var(--danger)]" : "text-[var(--text)]" },
            ].map((kpi) => (
              <Card key={kpi.label} padding="sm" className="rounded-[14px]">
                <p className="text-xs font-semibold text-[var(--text-muted)]">{kpi.label}</p>
                <p className={cn("mt-1 font-heading text-3xl font-extrabold tabular-nums", kpi.tone)}>
                  {kpi.value}
                </p>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Recent Admin Activity</CardTitle>
                <CardDescription>Audited actions executed by Super Admins.</CardDescription>
              </div>
            </CardHeader>
            {auditLogs.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No admin actions recorded yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {auditLogs.slice(0, 8).map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <span>
                      <Badge variant="blue" className="mr-2">{a.action}</Badge>
                      <span className="text-[var(--text-body)]">
                        {a.adminName} · {a.targetType} {a.targetId ? `(${a.targetId.slice(0, 12)})` : ""}
                      </span>
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">{fmtDate(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Users Management */}
      {tab === "users" && (
        <Card>
          <CardHeader className="flex-col sm:flex-row sm:items-center">
            <div>
              <CardTitle>User Management</CardTitle>
              <CardDescription>Search by display name, username, or 6-digit UID. Super Admins can edit any user&apos;s or admin&apos;s username.</CardDescription>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadUsers(userQuery);
              }}
              className="flex w-full gap-2 sm:w-80"
            >
              <Input
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search name, username, or UID..."
                aria-label="Search users"
                leftSlot={<Search className="h-4 w-4" aria-hidden="true" />}
              />
              <Button type="submit" variant="secondary" size="md">
                Search
              </Button>
            </form>
          </CardHeader>

          {users.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
              title="No matching users"
              description="Try another display name or 6-digit UID."
            />
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {users.map((u) => (
                <li
                  key={u.userId}
                  className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex items-center gap-3.5">
                    <Avatar name={u.displayName} avatarUrl={u.avatarUrl} size="md" status={u.presenceStatus} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[var(--text)]">{u.displayName}</p>
                        <Badge variant="blue">@{u.username}</Badge>
                        <Badge variant="neutral">#{u.uid}</Badge>
                        {u.role === "admin" && <Badge variant="yellow">Admin</Badge>}
                        <Badge variant={u.accountStatus === "active" ? "green" : "red"}>
                          {u.accountStatus}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Joined {fmtDate(u.registeredAt)} · {u.stats.totalMatches} matches ({u.stats.totalWins}W / {u.stats.totalLosses}L / {u.stats.totalDraws}D) · Best {u.stats.highestScore}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => {
                        setUsernameTarget(u);
                        setUsernameDraft(u.username);
                        setUsernameError("");
                      }}
                    >
                      Edit Username
                    </Button>
                    {u.role !== "admin" &&
                      (u.accountStatus === "active" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<Ban className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />}
                          className="text-[var(--danger)]"
                          onClick={() => setSuspendTarget(u)}
                        >
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          variant="success"
                          size="sm"
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => void handleToggleUserStatus(u, "active")}
                        >
                          Reactivate
                        </Button>
                      ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {/* Live Game Monitoring */}
      {tab === "games" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Live Game Monitoring</CardTitle>
              <CardDescription>Real-time snapshot of waiting lobbies, countdowns, and active matches.</CardDescription>
            </div>
            <Badge variant="blue">{games.length} active</Badge>
          </CardHeader>

          {games.length === 0 ? (
            <EmptyState
              icon={<Gamepad2 className="h-5 w-5" aria-hidden="true" />}
              title="No active rooms or matches"
              description="Active rooms and in-progress word-chain matches appear here live."
            />
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {games.map((g) => (
                <li key={g.roomId} className="flex flex-col gap-2.5 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[var(--text)]">{g.roomName}</p>
                      <Badge variant="blue">{g.roomCode}</Badge>
                      <Badge variant={g.roomStatus === "playing" ? "green" : "yellow"}>
                        {g.matchStatus || g.roomStatus}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Players ({g.playerCount}/{g.maxPlayers}):{" "}
                      {g.players.map((p) => `${p.displayName} (#${p.uid})`).join(", ") || "—"}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="font-heading text-lg font-extrabold tabular-nums text-[var(--text)]">
                      {g.successfulWordCount} / {g.wordTarget}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {g.currentWord ? `Last: ${g.currentWord} → ${g.requiredLetter}` : "In lobby"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {/* Moderation Management */}
      {tab === "moderation" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Add Moderation Term</CardTitle>
                <CardDescription>
                  Augments the built-in {builtInCount}-term engine list across all online matches immediately.
                </CardDescription>
              </div>
            </CardHeader>
            <form onSubmit={(e) => void handleAddWord(e)} className="space-y-4">
              <Input
                label="Term to block"
                value={wordDraft}
                onChange={(e) => setWordDraft(e.target.value)}
                placeholder="Normalized automatically"
              />
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[var(--text-muted)]">Category</p>
                <div className="grid grid-cols-2 gap-2">
                  {(["offensive", "adult", "abusive", "custom"] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setWordCategory(cat)}
                      className={cn(
                        "cursor-pointer rounded-[10px] border py-2 text-xs font-semibold capitalize",
                        wordCategory === cat
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                          : "border-[var(--border)] text-[var(--text-body)]"
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <Button
                type="submit"
                variant="primary"
                fullWidth
                loading={busy}
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                Add Term
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <div>
                <CardTitle>Custom Blocked Terms ({customWords.length})</CardTitle>
                <CardDescription>Database-managed moderation additions.</CardDescription>
              </div>
            </CardHeader>
            {customWords.length === 0 ? (
              <EmptyState
                icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
                title="No custom terms added"
                description={`The built-in ${builtInCount}-term offensive filter is active. Add extra terms on the left anytime.`}
              />
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {customWords.map((mw) => (
                  <li key={mw.word} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <span className="font-heading text-sm font-bold text-[var(--text)]">{mw.word}</span>
                      <Badge variant="red" className="ml-2">{mw.category}</Badge>
                      <p className="text-[11px] text-[var(--text-muted)]">Added by {mw.addedByName}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${mw.word}`}
                      onClick={() => void handleRemoveWord(mw.word)}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Reports & Suspicious Activity */}
      {tab === "reports" && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Reported Users ({reports.length})</CardTitle>
                <CardDescription>Player-submitted safety and conduct reports.</CardDescription>
              </div>
            </CardHeader>
            {reports.length === 0 ? (
              <EmptyState
                icon={<Flag className="h-5 w-5" aria-hidden="true" />}
                title="No reported users"
                description="All clear — player reports will appear here for review."
              />
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {reports.map((r) => (
                  <li key={r.id} className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[var(--text)]">
                          {r.targetName} (#{r.targetUid})
                        </p>
                        <Badge variant="red">{r.reason.replace("_", " ")}</Badge>
                        <Badge variant={r.status === "open" ? "yellow" : "neutral"}>{r.status}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Reported by {r.reporterName} · {fmtDate(r.createdAt)}
                        {r.details ? ` — "${r.details}"` : ""}
                      </p>
                    </div>
                    {r.status === "open" && (
                      <div className="flex gap-2">
                        <Button variant="success" size="sm" onClick={() => void handleResolveReport(r.id, "resolved")}>
                          Resolve
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => void handleResolveReport(r.id, "dismissed")}>
                          Dismiss
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Suspicious Match Activity</CardTitle>
                <CardDescription>Recent blocked offensive submissions and turn timeouts.</CardDescription>
              </div>
            </CardHeader>
            {suspicious.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No suspicious events recorded yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {suspicious.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <span>
                      <Badge variant={ev.eventType === "offensive_blocked" ? "red" : "yellow"} className="mr-2">
                        {ev.eventType}
                      </Badge>
                      <strong>{ev.actorName}</strong> {ev.actorUid ? `(#${ev.actorUid})` : ""} · Match {ev.matchId.slice(0, 8)}
                    </span>
                    <span className="text-[var(--text-muted)]">{fmtDate(ev.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Audit Log */}
      {tab === "audit" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Administrative Audit Log</CardTitle>
              <CardDescription>Immutable trail of Super Admin moderation and account actions.</CardDescription>
            </div>
          </CardHeader>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No audit log entries yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {auditLogs.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div>
                    <Badge variant="blue" className="mr-2">{a.action}</Badge>
                    <span className="font-semibold text-[var(--text)]">{a.adminName}</span>
                    <span className="ml-2 text-xs text-[var(--text-muted)]">
                      {a.targetType} {a.targetId ? `→ ${a.targetId}` : ""}
                    </span>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">{fmtDate(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {/* Edit Username Modal (Super Admin ONLY — works for users and admins) */}
      <Modal
        open={Boolean(usernameTarget)}
        onClose={() => {
          setUsernameTarget(null);
          setUsernameError("");
        }}
        title={`Edit username for ${usernameTarget?.displayName}`}
        description={
          usernameTarget?.role === "admin"
            ? "Super Admin account username update (logged in audit trail)."
            : "Update this player's unique username (logged in audit trail)."
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setUsernameTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() => void handleChangeUsername()}
            >
              Save Username
            </Button>
          </>
        }
      >
        <Input
          label="New username"
          value={usernameDraft}
          onChange={(e) => {
            setUsernameDraft(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""));
            if (usernameError) setUsernameError("");
          }}
          maxLength={24}
          helperText="3–24 lowercase letters, numbers, or underscores."
          error={usernameError}
          autoFocus
        />
      </Modal>

      {/* Suspend Confirmation Modal */}
      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title={`Suspend ${suspendTarget?.displayName}?`}
        description="This immediately revokes all active sessions and prevents sign-in until reactivated."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSuspendTarget(null)} autoFocus>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                if (suspendTarget) {
                  void handleToggleUserStatus(suspendTarget, "suspended", suspendReason);
                }
              }}
            >
              Confirm Suspend
            </Button>
          </>
        }
      >
        <Input
          label="Reason (recorded in audit log)"
          value={suspendReason}
          onChange={(e) => setSuspendReason(e.target.value)}
          placeholder="Optional note..."
        />
      </Modal>
    </AppShell>
  );
}
