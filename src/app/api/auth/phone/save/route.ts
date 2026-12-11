import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeE164Phone } from "@/lib/auth/phone";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const savePhoneSchema = z.object({
  dialCode: z.string().default("+90"),
  phone: z.string().min(5).max(24),
});

/**
 * Saves a validated E.164 mandatory phone number on the signed-in user's profile
 * (used in Free Hybrid Mode after Google OAuth or Email OTP confirmation).
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Kimlik servisi yapılandırılmamış." },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = savePhoneSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Lütfen geçerli bir cep telefonu numarası gir." },
      { status: 400 }
    );
  }

  const { e164, error: phoneError } = normalizeE164Phone(
    parsed.data.dialCode,
    parsed.data.phone
  );
  if (!e164) {
    return NextResponse.json(
      { error: phoneError ?? "Geçersiz cep telefonu numarası." },
      { status: 400 }
    );
  }

  const existingMeta =
    user.user_metadata && typeof user.user_metadata === "object"
      ? user.user_metadata
      : {};

  const { error: updateErr } = await supabase.auth.updateUser({
    data: {
      ...existingMeta,
      pending_phone: e164,
      verified_phone: e164,
      phone_saved_at: new Date().toISOString(),
    },
  });

  if (updateErr) {
    return NextResponse.json(
      { error: "Telefon numarası kaydedilemedi. Lütfen tekrar dene." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, phone: e164 });
}
