import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAdminAuditLog } from "@/lib/admin/audit";
import {
  ADMIN_PIN_COOKIE_NAME,
  checkPinLockout,
  clearFailedPinAttempts,
  createAdminPinCookieToken,
  isAdminPinEnabled,
  recordFailedPinAttempt,
  verifySubmittedAdminPin,
} from "@/lib/admin/pin";
import { isUserAdmin } from "@/lib/auth/roles";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const unlockSchema = z.object({
  pin: z.string().trim().min(1, "Yönetici PIN kodunu gir.").max(128),
});

function extractIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "local";
}

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Bulunamadı." }, { status: 404 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  // Stealth 404 for unauthenticated or non-admin requests
  if (!user || !isUserAdmin(user)) {
    return NextResponse.json({ error: "Bulunamadı." }, { status: 404 });
  }

  if (!isAdminPinEnabled()) {
    return NextResponse.json({ ok: true, pinEnabled: false });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }

  const parsed = unlockSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "PIN gerekli." },
      { status: 400 }
    );
  }

  const lockKey = `${user.id}:${extractIp(req)}`;
  const lockStatus = await checkPinLockout(lockKey);
  if (lockStatus.locked) {
    const minutes = Math.max(1, Math.ceil(lockStatus.retryAfterSeconds / 60));
    return NextResponse.json(
      {
        error: `Çok fazla hatalı PIN denemesi. Güvenlik nedeniyle ${minutes} dakika kilitlendi.`,
        locked: true,
        retryAfterSeconds: lockStatus.retryAfterSeconds,
      },
      { status: 429 }
    );
  }

  const valid = verifySubmittedAdminPin(parsed.data.pin);
  if (!valid) {
    const fail = await recordFailedPinAttempt(lockKey);
    await recordAdminAuditLog({
      actorEmail: user.email ?? user.id,
      action: "Hatalı Yönetici PIN",
      targetEmail: user.email ?? user.id,
      details: fail.lockedNow
        ? "5 hatalı deneme sonrası 15 dk kilitlendi"
        : `Kalan deneme hakkı: ${fail.remainingAttempts}`,
    });

    if (fail.lockedNow) {
      return NextResponse.json(
        {
          error:
            "5 kez hatalı PIN girildi. Panel erişimi 15 dakika boyunca kilitlendi.",
          locked: true,
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      {
        error: `Hatalı yönetici PIN kodu. Kalan deneme hakkı: ${fail.remainingAttempts}`,
        remainingAttempts: fail.remainingAttempts,
      },
      { status: 401 }
    );
  }

  await clearFailedPinAttempts(lockKey);
  const { token, maxAgeSeconds } = createAdminPinCookieToken(user.id);

  await recordAdminAuditLog({
    actorEmail: user.email ?? user.id,
    action: "Yönetici PIN Açıldı",
    targetEmail: user.email ?? user.id,
    details: "2. katman PIN kilidi doğrulandı (4 saat geçerli)",
  });

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_PIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  });

  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_PIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
