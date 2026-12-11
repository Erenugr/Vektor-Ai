import type { User } from "@supabase/supabase-js";

export type VektorRole = "user" | "moderator" | "admin";
export type VektorPlan = "free" | "plus" | "team";

export interface UserEntitlements {
  role: VektorRole;
  plan: VektorPlan;
  effectivePlan: VektorPlan;
  planExpiresAt: string | null;
  isPlanExpired: boolean;
  suspended: boolean;
  adminNote: string;
  isAdmin: boolean;
  isModerator: boolean;
}

export const ROLE_META: Record<
  VektorRole,
  { label: string; description: string; badgeClass: string }
> = {
  admin: {
    label: "Yönetici",
    description: "Tüm kullanıcı rollerini, üyelikleri ve sistem ayarlarını yönetir.",
    badgeClass: "border-rose-500/35 bg-rose-500/15 text-rose-200",
  },
  moderator: {
    label: "Moderatör",
    description: "Destek ve moderasyon yetkisine sahip ekip üyesi.",
    badgeClass: "border-sky-500/35 bg-sky-500/15 text-sky-200",
  },
  user: {
    label: "Kullanıcı",
    description: "Standart Vektor AI hesabı.",
    badgeClass: "border-slate-600/40 bg-slate-800/60 text-slate-300",
  },
};

export const PLAN_META: Record<
  VektorPlan,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  free: {
    label: "Başlangıç",
    shortLabel: "FREE",
    badgeClass: "border-slate-600/40 bg-slate-800/60 text-slate-300",
  },
  plus: {
    label: "Vektor Plus",
    shortLabel: "PLUS",
    badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  },
  team: {
    label: "Vektor Takım",
    shortLabel: "TAKIM",
    badgeClass: "border-violet-500/40 bg-violet-500/15 text-violet-200",
  },
};

export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return raw
    .split(/[,\s;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
}

export function isBootstrapAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return getAdminEmails().includes(normalized);
}

export function parseVektorRole(value: unknown): VektorRole {
  if (value === "admin" || value === "moderator" || value === "user") {
    return value;
  }
  return "user";
}

export function parseVektorPlan(value: unknown): VektorPlan {
  if (value === "plus" || value === "team" || value === "free") {
    return value;
  }
  return "free";
}

/**
 * Extracts tamper-resistant role and membership entitlements strictly from
 * Supabase Auth's server-only `app_metadata` + bootstrap `ADMIN_EMAILS`.
 */
export function getUserEntitlements(
  user: Pick<User, "email" | "app_metadata"> | null | undefined
): UserEntitlements {
  if (!user) {
    return {
      role: "user",
      plan: "free",
      effectivePlan: "free",
      planExpiresAt: null,
      isPlanExpired: false,
      suspended: false,
      adminNote: "",
      isAdmin: false,
      isModerator: false,
    };
  }

  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  const rawRole = parseVektorRole(appMeta.role);
  const bootstrapAdmin = isBootstrapAdminEmail(user.email);
  const role: VektorRole = bootstrapAdmin ? "admin" : rawRole;

  const plan = parseVektorPlan(appMeta.plan);
  const planExpiresAt =
    typeof appMeta.plan_expires_at === "string" &&
    appMeta.plan_expires_at.trim().length > 0
      ? appMeta.plan_expires_at.trim()
      : null;

  const isPlanExpired =
    plan !== "free" &&
    planExpiresAt !== null &&
    Number.isFinite(Date.parse(planExpiresAt)) &&
    Date.parse(planExpiresAt) < Date.now();

  const effectivePlan: VektorPlan = isPlanExpired ? "free" : plan;
  const suspended = appMeta.suspended === true;
  const adminNote =
    typeof appMeta.admin_note === "string" ? appMeta.admin_note : "";

  return {
    role,
    plan,
    effectivePlan,
    planExpiresAt,
    isPlanExpired,
    suspended,
    adminNote,
    isAdmin: role === "admin",
    isModerator: role === "admin" || role === "moderator",
  };
}

export function isUserAdmin(
  user: Pick<User, "email" | "app_metadata"> | null | undefined
): boolean {
  return getUserEntitlements(user).isAdmin;
}
