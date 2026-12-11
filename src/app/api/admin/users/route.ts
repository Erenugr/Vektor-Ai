import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import {
  listAdminAuditLogs,
  recordAdminAuditLog,
} from "@/lib/admin/audit";
import { requireAdminSession } from "@/lib/admin/session";
import {
  getUserEntitlements,
  PLAN_META,
  ROLE_META,
  type VektorPlan,
  type VektorRole,
} from "@/lib/auth/roles";

export interface AdminUserRecord {
  id: string;
  email: string;
  phone: string | null;
  providers: string[];
  role: VektorRole;
  plan: VektorPlan;
  effectivePlan: VektorPlan;
  planExpiresAt: string | null;
  isPlanExpired: boolean;
  suspended: boolean;
  adminNote: string;
  emailConfirmed: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  conversationCount: number;
}

function serializeAdminUser(
  user: User,
  conversationCount: number
): AdminUserRecord {
  const ent = getUserEntitlements(user);
  const userMeta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;

  const phone =
    (typeof userMeta.verified_phone === "string" && userMeta.verified_phone) ||
    (typeof userMeta.pending_phone === "string" && userMeta.pending_phone) ||
    user.phone ||
    null;

  const providers: string[] = [];
  if (Array.isArray(appMeta.providers)) {
    for (const p of appMeta.providers) {
      if (typeof p === "string" && p.trim()) providers.push(p.trim());
    }
  } else if (typeof appMeta.provider === "string" && appMeta.provider.trim()) {
    providers.push(appMeta.provider.trim());
  }
  if (providers.length === 0) {
    providers.push("email");
  }

  return {
    id: user.id,
    email: user.email ?? "(e-posta yok)",
    phone,
    providers,
    role: ent.role,
    plan: ent.plan,
    effectivePlan: ent.effectivePlan,
    planExpiresAt: ent.planExpiresAt,
    isPlanExpired: ent.isPlanExpired,
    suspended: ent.suspended || Boolean(user.banned_until && Date.parse(user.banned_until) > Date.now()),
    adminNote: ent.adminNote,
    emailConfirmed: Boolean(user.email_confirmed_at),
    createdAt: user.created_at,
    lastSignInAt: user.last_sign_in_at ?? null,
    conversationCount,
  };
}

export async function GET() {
  const session = await requireAdminSession();
  if (!session.ok) return session.response;

  const { adminClient } = session;

  try {
    // Fetch up to 500 users across pages if needed
    const allUsers: User[] = [];
    let page = 1;
    const perPage = 200;

    while (page <= 3) {
      const { data, error } = await adminClient.auth.admin.listUsers({
        page,
        perPage,
      });
      if (error) {
        return Response.json(
          { error: `Kullanıcı listesi alınamadı: ${error.message}` },
          { status: 500 }
        );
      }
      const batch = data?.users ?? [];
      allUsers.push(...batch);
      if (batch.length < perPage) break;
      page += 1;
    }

    // Fetch conversation counts per user + total messages (non-fatal if tables not created)
    const convCountByUser = new Map<string, number>();
    let totalConversations = 0;
    let totalMessages = 0;

    try {
      const { data: convRows } = await adminClient
        .from("conversations")
        .select("user_id");
      if (Array.isArray(convRows)) {
        totalConversations = convRows.length;
        for (const row of convRows) {
          const uid = String((row as { user_id?: string }).user_id ?? "");
          if (uid) {
            convCountByUser.set(uid, (convCountByUser.get(uid) ?? 0) + 1);
          }
        }
      }
    } catch {
      // Ignore if schema not migrated yet
    }

    try {
      const { count } = await adminClient
        .from("messages")
        .select("id", { count: "exact", head: true });
      if (typeof count === "number") {
        totalMessages = count;
      }
    } catch {
      // Ignore
    }

    const users = allUsers
      .map((u) => serializeAdminUser(u, convCountByUser.get(u.id) ?? 0))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const stats = {
      totalUsers: users.length,
      plusUsers: users.filter((u) => u.effectivePlan === "plus").length,
      teamUsers: users.filter((u) => u.effectivePlan === "team").length,
      adminCount: users.filter((u) => u.role === "admin").length,
      moderatorCount: users.filter((u) => u.role === "moderator").length,
      suspendedCount: users.filter((u) => u.suspended).length,
      activeLast7Days: users.filter(
        (u) => u.lastSignInAt && Date.parse(u.lastSignInAt) >= sevenDaysAgo
      ).length,
      totalConversations,
      totalMessages,
    };

    const auditLogs = await listAdminAuditLogs(40);

    return Response.json(
      {
        stats,
        users,
        auditLogs,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[Admin GET /users] Error:", err);
    return Response.json(
      { error: "Yönetici verileri yüklenirken beklenmeyen bir hata oluştu." },
      { status: 500 }
    );
  }
}

const createUserSchema = z.object({
  email: z.string().trim().email("Geçerli bir e-posta adresi gir."),
  password: z
    .string()
    .min(6, "Şifre en az 6 karakter olmalıdır.")
    .max(128),
  phone: z.string().trim().max(24).optional().default(""),
  role: z.enum(["user", "moderator", "admin"]).default("user"),
  plan: z.enum(["free", "plus", "team"]).default("free"),
  planDurationDays: z.number().int().min(1).max(3650).nullable().optional(),
  adminNote: z.string().trim().max(400).optional().default(""),
});

export async function POST(req: Request) {
  const session = await requireAdminSession();
  if (!session.ok) return session.response;

  const { actor, adminClient } = session;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ error: "Geçersiz istek gövdesi." }, { status: 400 });
  }

  const parsed = createUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Form doğrulama hatası." },
      { status: 400 }
    );
  }

  const { email, password, phone, role, plan, planDurationDays, adminNote } =
    parsed.data;

  const planExpiresAt =
    plan !== "free" && typeof planDurationDays === "number"
      ? new Date(Date.now() + planDurationDays * 86_400_000).toISOString()
      : null;

  const appMetadata: Record<string, unknown> = {
    role,
    plan,
    plan_expires_at: planExpiresAt,
    suspended: false,
    admin_note: adminNote,
  };

  const userMetadata: Record<string, unknown> = {};
  if (phone) {
    userMetadata.verified_phone = phone;
    userMetadata.pending_phone = phone;
    userMetadata.phone_saved_at = new Date().toISOString();
  }

  const { data, error } = await adminClient.auth.admin.createUser({
    email: email.toLowerCase(),
    password,
    email_confirm: true,
    app_metadata: appMetadata,
    user_metadata: userMetadata,
  });

  if (error || !data.user) {
    return Response.json(
      { error: error?.message ?? "Kullanıcı oluşturulamadı." },
      { status: 400 }
    );
  }

  await recordAdminAuditLog({
    actorEmail: actor.email ?? "admin",
    action: "Kullanıcı Oluşturuldu",
    targetEmail: data.user.email ?? email,
    details: `Rol: ${ROLE_META[role].label} · Plan: ${PLAN_META[plan].label}${
      planDurationDays && plan !== "free" ? ` (${planDurationDays} gün)` : ""
    }`,
  });

  return Response.json(
    { user: serializeAdminUser(data.user, 0) },
    { status: 201 }
  );
}
