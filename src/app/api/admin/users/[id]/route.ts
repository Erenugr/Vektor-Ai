import { z } from "zod";
import { recordAdminAuditLog } from "@/lib/admin/audit";
import { requireAdminSession } from "@/lib/admin/session";
import {
  getUserEntitlements,
  PLAN_META,
  ROLE_META,
} from "@/lib/auth/roles";

const updateUserSchema = z.object({
  role: z.enum(["user", "moderator", "admin"]).optional(),
  plan: z.enum(["free", "plus", "team"]).optional(),
  /**
   * Number of days from now to set plan_expires_at, OR `null` for unlimited (süresiz),
   * OR `undefined` to leave existing expiry unchanged.
   */
  planDurationDays: z.number().int().min(1).max(3650).nullable().optional(),
  suspended: z.boolean().optional(),
  adminNote: z.string().trim().max(400).optional(),
  phone: z.string().trim().max(24).optional(),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(req: Request, context: RouteContext) {
  const session = await requireAdminSession();
  if (!session.ok) return session.response;

  const { actor, adminClient } = session;
  const { id } = await context.params;

  if (!id || id.length < 10) {
    return Response.json({ error: "Geçersiz kullanıcı kimliği." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ error: "Geçersiz istek gövdesi." }, { status: 400 });
  }

  const parsed = updateUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Doğrulama hatası." },
      { status: 400 }
    );
  }

  const payload = parsed.data;

  // Guard against self-demotion or self-suspension
  if (id === actor.id) {
    if (payload.role && payload.role !== "admin") {
      return Response.json(
        { error: "Kendi yönetici yetkini buradan kaldıramazsın." },
        { status: 400 }
      );
    }
    if (payload.suspended === true) {
      return Response.json(
        { error: "Kendi yönetici hesabını askıya alamazsın." },
        { status: 400 }
      );
    }
  }

  const { data: existingData, error: fetchError } =
    await adminClient.auth.admin.getUserById(id);

  if (fetchError || !existingData.user) {
    return Response.json(
      { error: "Kullanıcı bulunamadı." },
      { status: 404 }
    );
  }

  const targetUser = existingData.user;
  const prevEnt = getUserEntitlements(targetUser);

  const nextRole = payload.role ?? prevEnt.role;
  const nextPlan = payload.plan ?? prevEnt.plan;
  const nextSuspended = payload.suspended ?? prevEnt.suspended;
  const nextNote =
    payload.adminNote !== undefined ? payload.adminNote : prevEnt.adminNote;

  let nextExpiresAt: string | null = prevEnt.planExpiresAt;
  if (nextPlan === "free") {
    nextExpiresAt = null;
  } else if (payload.planDurationDays !== undefined) {
    nextExpiresAt =
      payload.planDurationDays === null
        ? null
        : new Date(
            Date.now() + payload.planDurationDays * 86_400_000
          ).toISOString();
  }

  const nextAppMetadata: Record<string, unknown> = {
    ...(targetUser.app_metadata ?? {}),
    role: nextRole,
    plan: nextPlan,
    plan_expires_at: nextExpiresAt,
    suspended: nextSuspended,
    admin_note: nextNote,
    updated_by_admin: actor.email ?? actor.id,
    updated_at_admin: new Date().toISOString(),
  };

  const nextUserMetadata: Record<string, unknown> = {
    ...(targetUser.user_metadata ?? {}),
  };

  if (payload.phone !== undefined) {
    if (payload.phone.trim()) {
      nextUserMetadata.verified_phone = payload.phone.trim();
      nextUserMetadata.pending_phone = payload.phone.trim();
      nextUserMetadata.phone_saved_at = new Date().toISOString();
    } else {
      delete nextUserMetadata.verified_phone;
      delete nextUserMetadata.pending_phone;
    }
  }

  const { data: updatedData, error: updateError } =
    await adminClient.auth.admin.updateUserById(id, {
      app_metadata: nextAppMetadata,
      user_metadata: nextUserMetadata,
      ban_duration: nextSuspended ? "876000h" : "none",
    });

  if (updateError || !updatedData.user) {
    return Response.json(
      { error: updateError?.message ?? "Kullanıcı güncellenemedi." },
      { status: 500 }
    );
  }

  const changes: string[] = [];
  if (nextRole !== prevEnt.role) {
    changes.push(
      `Rol: ${ROLE_META[prevEnt.role].label} → ${ROLE_META[nextRole].label}`
    );
  }
  if (nextPlan !== prevEnt.plan || nextExpiresAt !== prevEnt.planExpiresAt) {
    const durationLabel =
      nextPlan === "free"
        ? ""
        : nextExpiresAt
          ? ` (${new Date(nextExpiresAt).toLocaleDateString("tr-TR")} tarihine kadar)`
          : " (Süresiz)";
    changes.push(
      `Plan: ${PLAN_META[prevEnt.plan].label} → ${PLAN_META[nextPlan].label}${durationLabel}`
    );
  }
  if (nextSuspended !== prevEnt.suspended) {
    changes.push(
      nextSuspended ? "Hesap askıya alındı" : "Hesap yeniden aktifleştirildi"
    );
  }
  if (payload.adminNote !== undefined && payload.adminNote !== prevEnt.adminNote) {
    changes.push("Yönetici notu güncellendi");
  }
  if (payload.phone !== undefined) {
    changes.push("Telefon numarası güncellendi");
  }

  if (changes.length > 0) {
    await recordAdminAuditLog({
      actorEmail: actor.email ?? "admin",
      action: "Kullanıcı Güncellendi",
      targetEmail: updatedData.user.email ?? id,
      details: changes.join(" · "),
    });
  }

  const nextEnt = getUserEntitlements(updatedData.user);
  const updatedUserMeta = (updatedData.user.user_metadata ?? {}) as Record<
    string,
    unknown
  >;

  return Response.json({
    ok: true,
    user: {
      id: updatedData.user.id,
      email: updatedData.user.email ?? "(e-posta yok)",
      phone:
        (typeof updatedUserMeta.verified_phone === "string" &&
          updatedUserMeta.verified_phone) ||
        (typeof updatedUserMeta.pending_phone === "string" &&
          updatedUserMeta.pending_phone) ||
        updatedData.user.phone ||
        null,
      role: nextEnt.role,
      plan: nextEnt.plan,
      effectivePlan: nextEnt.effectivePlan,
      planExpiresAt: nextEnt.planExpiresAt,
      isPlanExpired: nextEnt.isPlanExpired,
      suspended: nextEnt.suspended,
      adminNote: nextEnt.adminNote,
    },
  });
}

export async function DELETE(_req: Request, context: RouteContext) {
  const session = await requireAdminSession();
  if (!session.ok) return session.response;

  const { actor, adminClient } = session;
  const { id } = await context.params;

  if (!id || id.length < 10) {
    return Response.json({ error: "Geçersiz kullanıcı kimliği." }, { status: 400 });
  }

  if (id === actor.id) {
    return Response.json(
      { error: "Kendi yönetici hesabını silemezsin." },
      { status: 400 }
    );
  }

  const { data: existing } = await adminClient.auth.admin.getUserById(id);
  const targetEmail = existing?.user?.email ?? id;

  const { error } = await adminClient.auth.admin.deleteUser(id);
  if (error) {
    return Response.json(
      { error: `Kullanıcı silinemedi: ${error.message}` },
      { status: 500 }
    );
  }

  await recordAdminAuditLog({
    actorEmail: actor.email ?? "admin",
    action: "Kullanıcı Silindi",
    targetEmail,
    details: "Hesap kalıcı olarak kaldırıldı",
  });

  return Response.json({ ok: true });
}
