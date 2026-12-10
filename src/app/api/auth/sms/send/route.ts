import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeE164Phone } from "@/lib/auth/phone";
import {
  dispatchSmsViaGateway,
  generateSixDigitCode,
  getCooldownRemainingSec,
  getSmsOtpRecord,
  hashOtpCode,
  isCustomSmsGatewayConfigured,
  saveSmsOtpRecord,
} from "@/lib/auth/sms-otp";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const sendSchema = z.object({
  dialCode: z.string().default("+90"),
  phone: z.string().min(5).max(24),
});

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
    return NextResponse.json(
      { error: "SMS doğrulaması için önce e-posta veya Google adımını tamamla." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = sendSchema.safeParse(rawBody);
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
      { error: phoneError ?? "Geçersiz telefon numarası." },
      { status: 400 }
    );
  }

  const gateway = isCustomSmsGatewayConfigured();

  // If no custom Twilio/Netgsm env vars are set in Next.js, delegate to Supabase Native Phone Auth
  if (!gateway) {
    return NextResponse.json({
      ok: true,
      mode: "supabase_native",
      phone: e164,
    });
  }

  const existing = await getSmsOtpRecord(user.id);
  const waitSec = getCooldownRemainingSec(existing);
  if (waitSec > 0) {
    return NextResponse.json(
      {
        error: `Yeni SMS kodu istemek için ${waitSec} saniye bekle.`,
      },
      { status: 429 }
    );
  }

  const code = generateSixDigitCode();
  const sendRes = await dispatchSmsViaGateway(gateway, e164, code);
  if (!sendRes.ok) {
    return NextResponse.json(
      { error: sendRes.error ?? "SMS gönderilemedi." },
      { status: 502 }
    );
  }

  const now = Date.now();
  await saveSmsOtpRecord(user.id, {
    phone: e164,
    codeHash: hashOtpCode(user.id, e164, code),
    attempts: 0,
    sentAt: now,
    expiresAt: now + 5 * 60_000,
  });

  return NextResponse.json({
    ok: true,
    mode: "custom_gateway",
    phone: e164,
  });
}
