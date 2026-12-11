"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowClockwise,
  ArrowLeft,
  ChatCircleText,
  CheckCircle,
  ClockCounterClockwise,
  Code,
  Crown,
  GoogleLogo,
  Key,
  LockSimple,
  MagnifyingGlass,
  PencilSimple,
  Phone,
  Plus,
  Prohibit,
  ShieldCheck,
  Sparkle,
  SpinnerGap,
  Trash,
  UserCheck,
  UserPlus,
  UsersThree,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import type { AdminAuditLogEntry } from "@/lib/admin/audit";
import type { AdminUserRecord } from "@/app/api/admin/users/route";
import {
  PLAN_META,
  ROLE_META,
  type VektorPlan,
  type VektorRole,
} from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

interface AdminStats {
  totalUsers: number;
  plusUsers: number;
  teamUsers: number;
  adminCount: number;
  moderatorCount: number;
  suspendedCount: number;
  activeLast7Days: number;
  totalConversations: number;
  totalMessages: number;
}

interface AdminDashboardProps {
  actorId: string;
  actorEmail: string;
  serviceRoleConfigured: boolean;
  pinEnabled?: boolean;
}

type DurationPreset = "keep" | "7" | "30" | "90" | "365" | "unlimited";

const DURATION_OPTIONS: Array<{ id: Exclude<DurationPreset, "keep">; label: string; days: number | null }> = [
  { id: "7", label: "7 Gün", days: 7 },
  { id: "30", label: "30 Gün", days: 30 },
  { id: "90", label: "90 Gün", days: 90 },
  { id: "365", label: "1 Yıl", days: 365 },
  { id: "unlimited", label: "Süresiz", days: null },
];

function formatDateTR(iso: string | null): string {
  if (!iso) return "—";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "—";
  return new Date(ts).toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTimeTR(iso: string | null): string {
  if (!iso) return "—";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "—";
  return new Date(ts).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRemainingPlan(user: AdminUserRecord): string {
  if (user.plan === "free") return "Ücretsiz plan";
  if (!user.planExpiresAt) return "Süresiz aktif";
  const diffMs = Date.parse(user.planExpiresAt) - Date.now();
  if (diffMs <= 0) return `Süresi doldu (${formatDateTR(user.planExpiresAt)})`;
  const days = Math.ceil(diffMs / 86_400_000);
  return `${days} gün kaldı (${formatDateTR(user.planExpiresAt)})`;
}

export function AdminDashboard({
  actorId,
  actorEmail,
  serviceRoleConfigured,
  pinEnabled = false,
}: AdminDashboardProps) {
  const router = useRouter();
  const [locking, setLocking] = useState(false);
  const [tab, setTab] = useState<"users" | "audit">("users");
  const [loading, setLoading] = useState(serviceRoleConfigured);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | VektorRole>("all");
  const [planFilter, setPlanFilter] = useState<"all" | VektorPlan>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");

  // Quick action busy tracking
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Edit User Modal state
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [editRole, setEditRole] = useState<VektorRole>("user");
  const [editPlan, setEditPlan] = useState<VektorPlan>("free");
  const [editDuration, setEditDuration] = useState<DurationPreset>("keep");
  const [editPhone, setEditPhone] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editSuspended, setEditSuspended] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Create User Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState<VektorRole>("user");
  const [newPlan, setNewPlan] = useState<VektorPlan>("plus");
  const [newDuration, setNewDuration] = useState<Exclude<DurationPreset, "keep">>("30");
  const [newNote, setNewNote] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  async function handleLockPanel() {
    setLocking(true);
    try {
      await fetch("/api/admin/unlock", { method: "DELETE" });
      router.refresh();
    } finally {
      setLocking(false);
    }
  }

  const loadData = useCallback(async (isManualRefresh = false) => {
    if (!serviceRoleConfigured) return;
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const data = (await res.json()) as {
        error?: string;
        stats?: AdminStats;
        users?: AdminUserRecord[];
        auditLogs?: AdminAuditLogEntry[];
      };

      if (!res.ok) {
        throw new Error(data.error ?? "Kullanıcı verileri alınamadı.");
      }

      setStats(data.stats ?? null);
      setUsers(data.users ?? []);
      setAuditLogs(data.auditLogs ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Beklenmeyen bir hata oluştu."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [serviceRoleConfigured]);

  useEffect(() => {
    if (!serviceRoleConfigured) return;
    let cancelled = false;

    async function fetchInitial() {
      try {
        const res = await fetch("/api/admin/users", { cache: "no-store" });
        const data = (await res.json()) as {
          error?: string;
          stats?: AdminStats;
          users?: AdminUserRecord[];
          auditLogs?: AdminAuditLogEntry[];
        };

        if (cancelled) return;
        if (!res.ok) {
          throw new Error(data.error ?? "Kullanıcı verileri alınamadı.");
        }

        setStats(data.stats ?? null);
        setUsers(data.users ?? []);
        setAuditLogs(data.auditLogs ?? []);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Beklenmeyen bir hata oluştu."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [serviceRoleConfigured]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (planFilter !== "all" && u.effectivePlan !== planFilter) return false;
      if (statusFilter === "active" && u.suspended) return false;
      if (statusFilter === "suspended" && !u.suspended) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.phone && u.phone.toLowerCase().includes(q)) ||
        u.id.toLowerCase().includes(q) ||
        u.adminNote.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, planFilter, statusFilter]);

  function openEditModal(user: AdminUserRecord) {
    setEditingUser(user);
    setEditRole(user.role);
    setEditPlan(user.plan);
    setEditDuration("keep");
    setEditPhone(user.phone ?? "");
    setEditNote(user.adminNote ?? "");
    setEditSuspended(user.suspended);
    setConfirmDelete(false);
  }

  async function handleQuickTogglePlus(user: AdminUserRecord) {
    setBusyUserId(user.id);
    setError(null);
    const granting = user.effectivePlan === "free";

    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          granting
            ? { plan: "plus", planDurationDays: 30 }
            : { plan: "free", planDurationDays: null }
        ),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Plan güncellenemedi.");
      }

      showToast(
        granting
          ? `${user.email} kullanıcısına 30 günlük Vektor Plus verildi.`
          : `${user.email} kullanıcısı Başlangıç planına alındı.`
      );
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "İşlem başarısız oldu.");
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSavingEdit(true);
    setError(null);

    try {
      const durationObj = DURATION_OPTIONS.find((d) => d.id === editDuration);
      const body: Record<string, unknown> = {
        role: editRole,
        plan: editPlan,
        suspended: editSuspended,
        adminNote: editNote.trim(),
        phone: editPhone.trim(),
      };

      if (editPlan === "free") {
        body.planDurationDays = null;
      } else if (editDuration !== "keep" && durationObj) {
        body.planDurationDays = durationObj.days;
      }

      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Kullanıcı güncellenemedi.");
      }

      showToast(`${editingUser.email} başarıyla güncellendi.`);
      setEditingUser(null);
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Güncelleme başarısız.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteUser() {
    if (!editingUser) return;
    setSavingEdit(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Kullanıcı silinemedi.");
      }
      showToast(`${editingUser.email} hesabı silindi.`);
      setEditingUser(null);
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Silme işlemi başarısız.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setCreatingUser(true);
    setError(null);

    try {
      const durationObj = DURATION_OPTIONS.find((d) => d.id === newDuration);
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newEmail.trim(),
          password: newPassword,
          phone: newPhone.trim(),
          role: newRole,
          plan: newPlan,
          planDurationDays:
            newPlan === "free" ? null : (durationObj?.days ?? null),
          adminNote: newNote.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Kullanıcı oluşturulamadı.");
      }

      showToast(`${newEmail.trim()} hesabı oluşturuldu.`);
      setCreateOpen(false);
      setNewEmail("");
      setNewPassword("");
      setNewPhone("");
      setNewRole("user");
      setNewPlan("plus");
      setNewDuration("30");
      setNewNote("");
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kullanıcı oluşturulamadı.");
    } finally {
      setCreatingUser(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#090d16] text-slate-100">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#19243b] bg-[#0c1220]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-1.5 rounded-xl border border-[#1e2c48] bg-[#10182b] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Sohbete Dön</span>
            </Link>
            <div className="flex items-center gap-2">
              <VektorLogo size={26} />
              <span className="text-sm font-semibold tracking-tight text-white">
                Vektor Yönetim Paneli
              </span>
              <span className="rounded border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-200">
                ADMIN
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/codex"
              className="hidden items-center gap-1.5 rounded-xl border border-[#1e2c48] bg-[#10182b] px-2.5 py-1.5 text-xs font-medium text-violet-200 transition-colors hover:border-violet-400/50 sm:inline-flex"
            >
              <Code size={14} aria-hidden="true" />
              <span>Vektor Codex</span>
            </Link>
            <Link
              href="/status"
              className="hidden items-center gap-1.5 rounded-xl border border-[#1e2c48] bg-[#10182b] px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:border-emerald-400/50 md:inline-flex"
            >
              <ShieldCheck size={14} aria-hidden="true" />
              <span>Sistem</span>
            </Link>

            {pinEnabled && (
              <button
                type="button"
                onClick={() => void handleLockPanel()}
                disabled={locking}
                title="Yönetici PIN kilidini hemen kapat"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20 disabled:opacity-50"
              >
                <LockSimple size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Kilitle</span>
              </button>
            )}

            {serviceRoleConfigured && (
              <>
                <button
                  type="button"
                  onClick={() => void loadData(true)}
                  disabled={refreshing}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#1e2c48] bg-[#10182b] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50 disabled:opacity-50"
                >
                  <ArrowClockwise
                    size={14}
                    className={cn(refreshing && "animate-spin")}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Yenile</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                >
                  <UserPlus size={14} weight="bold" aria-hidden="true" />
                  <span>Kullanıcı Ekle</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {/* Actor Info Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1c2842] bg-[#0e1526] px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
              <ShieldCheck size={17} weight="fill" aria-hidden="true" />
            </span>
            <div>
              <p className="font-semibold text-white">
                Yönetici Oturumu Aktif
              </p>
              <p className="text-[11px] text-slate-400">{actorEmail}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-[#1c2842] bg-[#090d16] p-1">
            <button
              type="button"
              onClick={() => setTab("users")}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                tab === "users"
                  ? "bg-[#17233d] text-white"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <UsersThree size={14} aria-hidden="true" />
              <span>Kullanıcılar &amp; Roller</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("audit")}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                tab === "audit"
                  ? "bg-[#17233d] text-white"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <ClockCounterClockwise size={14} aria-hidden="true" />
              <span>İşlem Günlüğü ({auditLogs.length})</span>
            </button>
          </div>
        </div>

        {/* Success Toast & Error Banner */}
        {toast && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-4 py-2.5 text-xs font-medium text-emerald-200">
            <CheckCircle size={16} weight="fill" className="shrink-0 text-emerald-400" aria-hidden="true" />
            <span>{toast}</span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            <WarningCircle size={16} className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Setup Card when SUPABASE_SERVICE_ROLE_KEY is missing */}
        {!serviceRoleConfigured ? (
          <section className="rounded-2xl border border-amber-500/35 bg-[#12182b] p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-300">
                <Key size={20} aria-hidden="true" />
              </div>
              <div className="space-y-3">
                <div>
                  <h1 className="text-base font-semibold text-white">
                    Yönetim Paneli İçin Son 1 Anahtar Gerekli
                  </h1>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Tüm kayıtlı kullanıcıları listelemek, rollerini düzenlemek ve
                    manuel <strong>Vektor Plus</strong> üyeliği atamak için sunucu
                    taraflı yönetici anahtarını ortam değişkenlerine eklemen
                    yeterlidir.
                  </p>
                </div>

                <div className="rounded-xl border border-[#233252] bg-[#090d16] p-4 font-mono text-xs text-emerald-300">
                  <div>SUPABASE_SERVICE_ROLE_KEY=eyJ... (veya sb_secret_...)</div>
                  <div>ADMIN_EMAILS={actorEmail}</div>
                </div>

                <ol className="list-decimal space-y-1.5 pl-4 text-xs text-slate-300">
                  <li>
                    Veritabanı proje panelinde{" "}
                    <strong>Project Settings → API Keys</strong> bölümüne gir ve{" "}
                    <strong>Secret / service_role</strong> anahtarını kopyala.
                  </li>
                  <li>
                    Yerelde <code className="text-sky-300">.env.local</code>{" "}
                    dosyasına, canlıda Vercel{" "}
                    <strong>Environment Variables</strong> ekranına ekle.
                  </li>
                  <li>
                    Sunucuyu yeniden başlatıp bu sayfayı yenilediğinde tüm
                    kullanıcılar ve Plus atama kontrolleri anında aktif olur.
                  </li>
                </ol>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* KPI Summary Cards */}
            <section
              aria-label="Sistem özet metrikleri"
              className="grid grid-cols-2 gap-3 lg:grid-cols-5"
            >
              <div className="rounded-2xl border border-[#1c2842] bg-[#0e1526] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Toplam Kullanıcı</span>
                  <UsersThree size={16} className="text-sky-400" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-bold text-white">
                  {stats?.totalUsers ?? 0}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Son 7 günde {stats?.activeLast7Days ?? 0} aktif
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-500/25 bg-[#0e1924] p-4">
                <div className="flex items-center justify-between text-xs text-emerald-300/90">
                  <span>Vektor Plus &amp; Takım</span>
                  <Crown size={16} weight="fill" className="text-emerald-400" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-bold text-white">
                  {(stats?.plusUsers ?? 0) + (stats?.teamUsers ?? 0)}
                </p>
                <p className="mt-1 text-[11px] text-emerald-300/75">
                  {stats?.plusUsers ?? 0} Plus · {stats?.teamUsers ?? 0} Takım
                </p>
              </div>

              <div className="rounded-2xl border border-[#1c2842] bg-[#0e1526] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Yönetici &amp; Moderatör</span>
                  <ShieldCheck size={16} className="text-rose-400" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-bold text-white">
                  {(stats?.adminCount ?? 0) + (stats?.moderatorCount ?? 0)}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {stats?.adminCount ?? 0} Admin · {stats?.moderatorCount ?? 0} Mod
                </p>
              </div>

              <div className="rounded-2xl border border-[#1c2842] bg-[#0e1526] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Askıya Alınanlar</span>
                  <Prohibit size={16} className="text-amber-400" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-bold text-white">
                  {stats?.suspendedCount ?? 0}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Erişimi kısıtlı hesap
                </p>
              </div>

              <div className="col-span-2 rounded-2xl border border-[#1c2842] bg-[#0e1526] p-4 lg:col-span-1">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Sohbet &amp; Mesaj</span>
                  <ChatCircleText size={16} className="text-violet-400" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-bold text-white">
                  {stats?.totalConversations ?? 0}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Toplam {stats?.totalMessages ?? 0} mesaj
                </p>
              </div>
            </section>

            {tab === "users" ? (
              <section className="rounded-2xl border border-[#1c2842] bg-[#0e1526]">
                {/* Search & Filter Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#19243b] p-4">
                  <div className="relative min-w-[240px] flex-1">
                    <MagnifyingGlass
                      size={15}
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="E-posta, telefon numarası, not veya kullanıcı ID ara..."
                      aria-label="Kullanıcılarda ara"
                      className="w-full rounded-xl border border-[#223252] bg-[#090d16] py-2 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={planFilter}
                      onChange={(e) =>
                        setPlanFilter(e.target.value as "all" | VektorPlan)
                      }
                      aria-label="Plan filtresi"
                      className="rounded-xl border border-[#223252] bg-[#090d16] px-2.5 py-2 text-xs text-slate-200 focus:border-sky-400/60 focus:outline-none"
                    >
                      <option value="all">Tüm Planlar</option>
                      <option value="plus">Vektor Plus</option>
                      <option value="team">Vektor Takım</option>
                      <option value="free">Başlangıç</option>
                    </select>

                    <select
                      value={roleFilter}
                      onChange={(e) =>
                        setRoleFilter(e.target.value as "all" | VektorRole)
                      }
                      aria-label="Rol filtresi"
                      className="rounded-xl border border-[#223252] bg-[#090d16] px-2.5 py-2 text-xs text-slate-200 focus:border-sky-400/60 focus:outline-none"
                    >
                      <option value="all">Tüm Roller</option>
                      <option value="admin">Yönetici</option>
                      <option value="moderator">Moderatör</option>
                      <option value="user">Kullanıcı</option>
                    </select>

                    <select
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(
                          e.target.value as "all" | "active" | "suspended"
                        )
                      }
                      aria-label="Durum filtresi"
                      className="rounded-xl border border-[#223252] bg-[#090d16] px-2.5 py-2 text-xs text-slate-200 focus:border-sky-400/60 focus:outline-none"
                    >
                      <option value="all">Tüm Durumlar</option>
                      <option value="active">Aktif</option>
                      <option value="suspended">Askıda</option>
                    </select>
                  </div>
                </div>

                {/* Users Table */}
                {loading ? (
                  <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
                    <SpinnerGap size={18} className="animate-spin text-emerald-400" aria-hidden="true" />
                    <span>Kullanıcılar yükleniyor...</span>
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="py-16 text-center text-xs text-slate-400">
                    Seçili filtrelere uyan kullanıcı bulunamadı.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#19243b] bg-[#0b111e] text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                          <th className="px-4 py-3">Kullanıcı</th>
                          <th className="px-4 py-3">Rol</th>
                          <th className="px-4 py-3">Üyelik Planı</th>
                          <th className="px-4 py-3">Aktivite</th>
                          <th className="px-4 py-3 text-right">Hızlı İşlemler</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#172136]">
                        {filteredUsers.map((user) => {
                          const isSelf = user.id === actorId;
                          const isBusy = busyUserId === user.id;
                          const isPlusActive = user.effectivePlan !== "free";
                          const hasGoogle = user.providers.includes("google");

                          return (
                            <tr
                              key={user.id}
                              className={cn(
                                "transition-colors hover:bg-[#121c33]/70",
                                user.suspended && "opacity-65"
                              )}
                            >
                              <td className="px-4 py-3.5">
                                <div className="flex items-start gap-2.5">
                                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#233252] bg-[#10182b] text-xs font-bold text-sky-300">
                                    {user.email.slice(0, 1).toUpperCase()}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-white">
                                        {user.email}
                                      </span>
                                      {isSelf && (
                                        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                                          Sen
                                        </span>
                                      )}
                                      {hasGoogle && (
                                        <span
                                          title="Google ile bağlı"
                                          className="inline-flex items-center gap-0.5 rounded bg-[#18233a] px-1.5 py-0.5 text-[10px] text-slate-300"
                                        >
                                          <GoogleLogo size={11} weight="bold" aria-hidden="true" />
                                          Google
                                        </span>
                                      )}
                                      {user.suspended && (
                                        <span className="rounded border border-red-500/35 bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-300">
                                          Askıda
                                        </span>
                                      )}
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                                      {user.phone ? (
                                        <span className="inline-flex items-center gap-1 font-mono text-slate-300">
                                          <Phone size={11} className="text-emerald-400" aria-hidden="true" />
                                          {user.phone}
                                        </span>
                                      ) : (
                                        <span className="text-slate-500">
                                          Telefon kayıtlı değil
                                        </span>
                                      )}
                                      {user.adminNote && (
                                        <span className="rounded bg-[#141f36] px-1.5 py-0.5 text-[10px] text-amber-200/90">
                                          Not: {user.adminNote}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <span
                                  className={cn(
                                    "inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-semibold",
                                    ROLE_META[user.role].badgeClass
                                  )}
                                >
                                  {ROLE_META[user.role].label}
                                </span>
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="space-y-1">
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold",
                                      PLAN_META[user.effectivePlan].badgeClass
                                    )}
                                  >
                                    {user.effectivePlan !== "free" && (
                                      <Crown size={11} weight="fill" aria-hidden="true" />
                                    )}
                                    {PLAN_META[user.effectivePlan].label}
                                  </span>
                                  <p
                                    className={cn(
                                      "text-[10.5px]",
                                      user.isPlanExpired
                                        ? "text-amber-300"
                                        : "text-slate-400"
                                    )}
                                  >
                                    {formatRemainingPlan(user)}
                                  </p>
                                </div>
                              </td>

                              <td className="px-4 py-3.5 text-[11px] text-slate-400">
                                <div>
                                  <strong className="text-slate-200">
                                    {user.conversationCount}
                                  </strong>{" "}
                                  sohbet
                                </div>
                                <div className="mt-0.5">
                                  Kayıt: {formatDateTR(user.createdAt)}
                                </div>
                                <div>
                                  Son giriş: {formatDateTimeTR(user.lastSignInAt)}
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleQuickTogglePlus(user)}
                                    className={cn(
                                      "inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50",
                                      isPlusActive
                                        ? "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                                        : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                                    )}
                                  >
                                    {isBusy ? (
                                      <SpinnerGap
                                        size={12}
                                        className="animate-spin"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Crown size={12} weight="fill" aria-hidden="true" />
                                    )}
                                    <span>
                                      {isPlusActive ? "Free'ye Al" : "+ Plus Ver"}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openEditModal(user)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#243454] bg-[#10182b] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white"
                                  >
                                    <PencilSimple size={12} aria-hidden="true" />
                                    <span>Düzenle</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : (
              /* Audit Log Tab */
              <section className="rounded-2xl border border-[#1c2842] bg-[#0e1526] p-4">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Son Yönetici İşlemleri
                    </h2>
                    <p className="text-xs text-slate-400">
                      Rol değişiklikleri, manuel Plus tanımlamaları ve hesap
                      durumu aksiyonları otomatik kaydedilir.
                    </p>
                  </div>
                </div>

                {auditLogs.length === 0 ? (
                  <p className="py-12 text-center text-xs text-slate-500">
                    Henüz kaydedilmiş yönetici işlemi yok.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1a2640] bg-[#0b111e] px-3.5 py-2.5 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-violet-200">
                              {log.action}
                            </span>
                            <span className="font-semibold text-white">
                              {log.targetEmail}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-slate-300">
                            {log.details}
                          </p>
                        </div>
                        <div className="text-right text-[11px] text-slate-400">
                          <div>Yapan: {log.actorEmail}</div>
                          <div>{formatDateTimeTR(log.timestamp)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#243454] bg-[#0e1526] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#19243b] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Kullanıcı Rolü &amp; Üyelik Düzenle
                </h2>
                <p className="text-xs text-slate-400">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Kapat"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-[#17233d] hover:text-white"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 p-5">
              {/* Role Selector */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Kullanıcı Rolü
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["user", "moderator", "admin"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={editingUser.id === actorId && r !== "admin"}
                      onClick={() => setEditRole(r)}
                      className={cn(
                        "cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                        editRole === r
                          ? "border-sky-400 bg-[#172542] text-white"
                          : "border-[#1e2c48] bg-[#0a0f1c] text-slate-400 hover:text-slate-200"
                      )}
                    >
                      {ROLE_META[r].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Plan Selector */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Üyelik Planı
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["free", "plus", "team"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setEditPlan(p);
                        if (p !== "free" && editingUser.plan === "free" && editDuration === "keep") {
                          setEditDuration("30");
                        }
                      }}
                      className={cn(
                        "flex cursor-pointer items-center justify-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                        editPlan === p
                          ? p === "plus"
                            ? "border-emerald-400 bg-emerald-500/15 text-emerald-200"
                            : p === "team"
                              ? "border-violet-400 bg-violet-500/15 text-violet-200"
                              : "border-sky-400 bg-[#172542] text-white"
                          : "border-[#1e2c48] bg-[#0a0f1c] text-slate-400 hover:text-slate-200"
                      )}
                    >
                      {p !== "free" && <Crown size={12} weight="fill" aria-hidden="true" />}
                      <span>{PLAN_META[p].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Plan Duration */}
              {editPlan !== "free" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Üyelik Süresi
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {editingUser.plan !== "free" && (
                      <button
                        type="button"
                        onClick={() => setEditDuration("keep")}
                        className={cn(
                          "cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          editDuration === "keep"
                            ? "border-sky-400 bg-[#172542] text-white"
                            : "border-[#1e2c48] bg-[#0a0f1c] text-slate-400"
                        )}
                      >
                        Mevcut Süreyi Koru
                      </button>
                    )}
                    {DURATION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEditDuration(opt.id)}
                        className={cn(
                          "cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          editDuration === opt.id
                            ? "border-emerald-400 bg-emerald-500/15 text-emerald-200"
                            : "border-[#1e2c48] bg-[#0a0f1c] text-slate-400 hover:text-slate-200"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Phone & Admin Note */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-phone"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Cep Telefonu
                  </label>
                  <input
                    id="edit-phone"
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+905XXXXXXXXX"
                    className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-note"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Yönetici Notu
                  </label>
                  <input
                    id="edit-note"
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Örn: Havale ile 1 yıllık Plus"
                    className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  />
                </div>
              </div>

              {/* Suspend Toggle */}
              {editingUser.id !== actorId && (
                <div className="flex items-center justify-between rounded-xl border border-[#1e2c48] bg-[#0b111e] px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-medium text-slate-200">
                      Hesabı Askıya Al
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Askıya alınan kullanıcı yeni oturum açamaz.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={editSuspended}
                    onClick={() => setEditSuspended((s) => !s)}
                    className={cn(
                      "relative h-6 w-11 cursor-pointer rounded-full transition-colors",
                      editSuspended ? "bg-red-500" : "bg-[#223252]"
                    )}
                  >
                    <span
                      className={cn(
                        "block h-4 w-4 translate-x-1 rounded-full bg-white transition-transform",
                        editSuspended && "translate-x-6"
                      )}
                    />
                  </button>
                </div>
              )}

              {/* Actions Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#19243b] pt-4">
                {editingUser.id !== actorId ? (
                  confirmDelete ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void handleDeleteUser()}
                        className="cursor-pointer rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                      >
                        Evet, Kalıcı Sil
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="cursor-pointer rounded-xl border border-[#243454] px-2.5 py-1.5 text-xs text-slate-300"
                      >
                        Vazgeç
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
                    >
                      <Trash size={13} aria-hidden="true" />
                      <span>Hesabı Sil</span>
                    </button>
                  )
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Kendi yönetici hesabın korumalıdır.
                  </span>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="cursor-pointer rounded-xl border border-[#243454] bg-[#10182b] px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    İptal
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {savingEdit ? (
                      <SpinnerGap size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <UserCheck size={14} weight="bold" aria-hidden="true" />
                    )}
                    <span>Değişiklikleri Kaydet</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create New User Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#243454] bg-[#0e1526] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#19243b] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Manuel Yeni Kullanıcı Oluştur
                </h2>
                <p className="text-xs text-slate-400">
                  E-posta onaylı hesap açıp doğrudan Vektor Plus veya rol
                  atayabilirsin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Kapat"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-[#17233d] hover:text-white"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-email"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    E-posta *
                  </label>
                  <input
                    id="new-email"
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="kullanici@ornek.com"
                    className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Geçici Şifre *
                  </label>
                  <input
                    id="new-password"
                    type="text"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="En az 6 karakter"
                    className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-phone"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Cep Telefonu (Opsiyonel)
                  </label>
                  <input
                    id="new-phone"
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+905XXXXXXXXX"
                    className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-role"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Rol
                  </label>
                  <select
                    id="new-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as VektorRole)}
                    className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  >
                    <option value="user">Kullanıcı</option>
                    <option value="moderator">Moderatör</option>
                    <option value="admin">Yönetici</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-plan"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Başlangıç Planı
                  </label>
                  <select
                    id="new-plan"
                    value={newPlan}
                    onChange={(e) => setNewPlan(e.target.value as VektorPlan)}
                    className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                  >
                    <option value="free">Başlangıç (Ücretsiz)</option>
                    <option value="plus">Vektor Plus</option>
                    <option value="team">Vektor Takım</option>
                  </select>
                </div>
                {newPlan !== "free" && (
                  <div>
                    <label
                      htmlFor="new-duration"
                      className="mb-1 block text-xs font-medium text-slate-300"
                    >
                      Üyelik Süresi
                    </label>
                    <select
                      id="new-duration"
                      value={newDuration}
                      onChange={(e) =>
                        setNewDuration(
                          e.target.value as Exclude<DurationPreset, "keep">
                        )
                      }
                      className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                    >
                      {DURATION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="new-note"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Yönetici Notu
                </label>
                <input
                  id="new-note"
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Örn: VIP müşteri — manuel aktif edildi"
                  className="w-full rounded-xl border border-[#223252] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-sky-400/60 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#19243b] pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="cursor-pointer rounded-xl border border-[#243454] bg-[#10182b] px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {creatingUser ? (
                    <SpinnerGap size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus size={14} weight="bold" aria-hidden="true" />
                  )}
                  <span>Kullanıcıyı Oluştur</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminAccessGate({
  mode,
  userEmail,
  hasAdminEmailsConfigured,
}: {
  mode: "unauthenticated" | "forbidden";
  userEmail?: string | null;
  hasAdminEmailsConfigured: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#090d16] p-4 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-[#1e2c48] bg-[#0e1526] p-6 shadow-2xl">
        <div className="mb-4 flex items-center gap-2.5">
          <VektorLogo size={30} />
          <div>
            <h1 className="text-base font-semibold text-white">
              Vektor Yönetim Paneli
            </h1>
            <p className="text-xs text-slate-400">
              Yetkilendirilmiş Yönetici Alanı
            </p>
          </div>
        </div>

        {mode === "unauthenticated" ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs text-sky-200">
              <LockSimple size={17} className="mt-0.5 shrink-0 text-sky-400" aria-hidden="true" />
              <p>
                Yönetim paneline erişmek için önce yönetici e-posta hesabınla
                giriş yapmalısın.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/auth"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <Sparkle size={14} weight="fill" aria-hidden="true" />
                <span>Giriş Yap</span>
              </Link>
              <Link
                href="/"
                className="rounded-xl border border-[#243454] bg-[#10182b] px-4 py-2.5 text-xs font-medium text-slate-300 hover:text-white"
              >
                Ana Sayfa
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
              <Prohibit size={17} className="mt-0.5 shrink-0 text-rose-400" aria-hidden="true" />
              <div>
                <p className="font-semibold">Erişim Yetkisi Yok (403)</p>
                <p className="mt-1 text-rose-200/85">
                  <strong>{userEmail}</strong> hesabında yönetici yetkisi
                  bulunmuyor.
                </p>
              </div>
            </div>

            {!hasAdminEmailsConfigured && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                <p className="font-semibold">İlk Yönetici Kurulumu</p>
                <p className="mt-1 leading-relaxed text-amber-100/85">
                  Henüz hiç yönetici tanımlanmamış. Kendi hesabını ilk yönetici
                  yapmak için <code className="text-white">.env.local</code> ve
                  Vercel ortam değişkenlerine şunu ekle:
                </p>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-[#090d16] p-2.5 font-mono text-[11px] text-emerald-300">
                  {`ADMIN_EMAILS=${userEmail ?? "senin@epostan.com"}\nSUPABASE_SERVICE_ROLE_KEY=...`}
                </pre>
              </div>
            )}

            <Link
              href="/"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#243454] bg-[#10182b] px-4 py-2.5 text-xs font-medium text-slate-200 hover:border-sky-400/50 hover:text-white"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Çalışma Alanına Dön</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
