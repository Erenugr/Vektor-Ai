import type { SupabaseClient, User } from "@supabase/supabase-js";
import { hasValidAdminPinCookie } from "@/lib/admin/pin";
import { isUserAdmin } from "@/lib/auth/roles";
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AdminSessionResult =
  | {
      ok: true;
      actor: User;
      adminClient: SupabaseClient;
    }
  | {
      ok: false;
      response: Response;
    };

export async function requireAdminSession(): Promise<AdminSessionResult> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      ok: false,
      response: Response.json({ error: "Bulunamadı." }, { status: 404 }),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  // Stealth 404: do not reveal admin API existence to unauthenticated or non-admin visitors
  if (!user || !isUserAdmin(user)) {
    return {
      ok: false,
      response: Response.json({ error: "Bulunamadı." }, { status: 404 }),
    };
  }

  // Enforce 2nd-layer Admin PIN cookie when ADMIN_ACCESS_PIN is configured
  const pinUnlocked = await hasValidAdminPinCookie(user.id);
  if (!pinUnlocked) {
    return {
      ok: false,
      response: Response.json(
        {
          error: "Yönetici PIN kilidi açılmadan işlem yapılamaz.",
          code: "ADMIN_PIN_REQUIRED",
        },
        { status: 423 }
      ),
    };
  }

  if (!isSupabaseAdminConfigured()) {
    return {
      ok: false,
      response: Response.json(
        {
          error:
            "Yönetici veritabanı anahtarı (SUPABASE_SERVICE_ROLE_KEY) henüz tanımlı değil.",
          code: "SERVICE_ROLE_MISSING",
        },
        { status: 503 }
      ),
    };
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      response: Response.json(
        {
          error: "Yönetici istemcisi başlatılamadı.",
          code: "SERVICE_ROLE_MISSING",
        },
        { status: 503 }
      ),
    };
  }

  return { ok: true, actor: user, adminClient };
}
