import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  clearSmsOtpRecord,
  getSmsOtpRecord,
  hashOtpCode,
  saveSmsOtpRecord,
} from "@/lib/auth/sms-otp";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const verifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Lütfen 6 haneli SMS doğrulama kodunu gir."),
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
    return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = verifySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Geçersiz SMS doğrulama kodu.",
      },
      { status: 400 }
    );
  }

  const record = await getSmsOtpRecord(user.id);
  if (!record || Date.now() > record.expiresAt) {
    await clearSmsOtpRecord(user.id);
    return NextResponse.json(
      {
        error:
          "SMS doğrulama kodunun süresi dolmuş. Lütfen yeni kod gönder.",
      },
      { status: 400 }
    );
  }

  if (record.attempts >= 5) {
    await clearSmsOtpRecord(user.id);
    return NextResponse.json(
      {
        error:
          "Çok fazla hatalı deneme yapıldı. Lütfen yeni bir SMS kodu iste.",
      },
      { status: 429 }
    );
  }

  const expectedBuf = Buffer.from(record.codeHash, "hex");
  const actualBuf = Buffer.from(
    hashOtpCode(user.id, record.phone, parsed.data.code),
    "hex"
  );

  const isMatch =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!isMatch) {
    await saveSmsOtpRecord(user.id, {
      ...record,
      attempts: record.attempts + 1,
    });
    return NextResponse.json(
      { error: "Girdiğin SMS doğrulama kodu hatalı." },
      { status: 400 }
    );
  }

  await clearSmsOtpRecord(user.id);

  const existingMeta =
    user.user_metadata && typeof user.user_metadata === "object"
      ? user.user_metadata
      : {};

  const { error: updateErr } = await supabase.auth.updateUser({
    data: {
      ...existingMeta,
      phone_verified: true,
      verified_phone: record.phone,
      phone_verified_at: new Date().toISOString(),
    },
  });

  if (updateErr) {
    return NextResponse.json(
      { error: "Telefon doğrulaması hesaba kaydedilemedi." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, phone: record.phone });
}
