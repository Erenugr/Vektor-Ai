import type { SupabaseClient, User } from "@supabase/supabase-js";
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
      response: Response.json(
        {
          error: "Kimlik servisi yapılandırılmamış.",
          code: "AUTH_UNAVAILABLE",
        },
        { status: 503 }
      ),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  if (!user) {
    return {
      ok: false,
      response: Response.json(
        { error: "Bu işlem için yönetici girişi gerekli.", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }

  if (!isUserAdmin(user)) {
    return {
      ok: false,
      response: Response.json(
        { error: "Bu alana erişim yetkin bulunmuyor.", code: "FORBIDDEN" },
        { status: 403 }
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
