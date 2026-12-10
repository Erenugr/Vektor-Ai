import crypto from "crypto";
import { Redis } from "@upstash/redis";

export interface StoredSmsOtp {
  phone: string;
  codeHash: string;
  attempts: number;
  sentAt: number;
  expiresAt: number;
}

const OTP_TTL_SECONDS = 300; // 5 minutes
const RESEND_COOLDOWN_MS = 45_000;

// In-memory fallback for local dev if Redis is temporarily unavailable
const memoryOtpMap = new Map<string, StoredSmsOtp>();

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function getOtpSecret(): string {
  return (
    process.env.SMS_OTP_SECRET?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    "vektor-local-otp-secret"
  );
}

export function hashOtpCode(userId: string, phone: string, code: string): string {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(`${userId}:${phone}:${code}`)
    .digest("hex");
}

export function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function isCustomSmsGatewayConfigured(): "twilio" | "netgsm" | null {
  if (
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    process.env.TWILIO_FROM_NUMBER?.trim()
  ) {
    return "twilio";
  }
  if (
    process.env.NETGSM_USERCODE?.trim() &&
    process.env.NETGSM_PASSWORD?.trim() &&
    process.env.NETGSM_MSGHEADER?.trim()
  ) {
    return "netgsm";
  }
  return null;
}

export async function getSmsOtpRecord(
  userId: string
): Promise<StoredSmsOtp | null> {
  const key = `vektor:sms_otp:${userId}`;
  const redis = getRedisClient();
  if (redis) {
    try {
      const record = await redis.get<StoredSmsOtp | null>(key);
      if (record) return record;
    } catch {
      // Fall back to memory map
    }
  }
  const mem = memoryOtpMap.get(key) ?? null;
  if (mem && Date.now() > mem.expiresAt) {
    memoryOtpMap.delete(key);
    return null;
  }
  return mem;
}

export async function saveSmsOtpRecord(
  userId: string,
  record: StoredSmsOtp
): Promise<void> {
  const key = `vektor:sms_otp:${userId}`;
  memoryOtpMap.set(key, record);
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(key, record, { ex: OTP_TTL_SECONDS });
    } catch {
      // Memory fallback already set
    }
  }
}

export async function clearSmsOtpRecord(userId: string): Promise<void> {
  const key = `vektor:sms_otp:${userId}`;
  memoryOtpMap.delete(key);
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.del(key);
    } catch {
      // Ignore
    }
  }
}

export function getCooldownRemainingSec(existing: StoredSmsOtp | null): number {
  if (!existing) return 0;
  const elapsed = Date.now() - existing.sentAt;
  if (elapsed >= RESEND_COOLDOWN_MS) return 0;
  return Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
}

export async function dispatchSmsViaGateway(
  gateway: "twilio" | "netgsm",
  phoneE164: string,
  code: string
): Promise<{ ok: boolean; error?: string }> {
  const messageBody = `Vektor AI dogrulama kodunuz: ${code}. Guvenliginiz icin bu kodu kimseyle paylasmayin.`;

  if (gateway === "twilio") {
    const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const token = process.env.TWILIO_AUTH_TOKEN!.trim();
    const from = process.env.TWILIO_FROM_NUMBER!.trim();
    const authHeader = Buffer.from(`${sid}:${token}`).toString("base64");

    const params = new URLSearchParams({
      To: phoneE164,
      From: from,
      Body: messageBody,
    });

    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!res.ok) {
      await res.body?.cancel().catch(() => null);
      return {
        ok: false,
        error: "SMS gönderilemedi. Numaranı kontrol edip tekrar dene.",
      };
    }
    return { ok: true };
  }

  // Netgsm REST / HTTP API (Turkey)
  const usercode = process.env.NETGSM_USERCODE!.trim();
  const password = process.env.NETGSM_PASSWORD!.trim();
  const msgheader = process.env.NETGSM_MSGHEADER!.trim();
  const gsmNo = phoneE164.startsWith("+90")
    ? phoneE164.slice(3)
    : phoneE164.replace(/^\+/, "");

  const xmlPayload = `<?xml version="1.0" encoding="UTF-8"?>
<mainbody>
  <header>
    <company dil="TR">Netgsm</company>
    <usercode>${usercode}</usercode>
    <password>${password}</password>
    <type>1:n</type>
    <msgheader>${msgheader}</msgheader>
  </header>
  <body>
    <msg><![CDATA[${messageBody}]]></msg>
    <no>${gsmNo}</no>
  </body>
</mainbody>`;

  const res = await fetch("https://api.netgsm.com.tr/sms/send/xml", {
    method: "POST",
    headers: { "Content-Type": "application/xml; charset=utf-8" },
    body: xmlPayload,
    signal: AbortSignal.timeout(15_000),
  });

  const respText = (await res.text().catch(() => "")).trim();
  // Netgsm success responses start with "00", "01", or "02" followed by bulk ID
  if (!res.ok || !/^(00|01|02)\b/.test(respText)) {
    return {
      ok: false,
      error: "SMS servisi gönderimi reddetti. SMS başlığı/yetki ayarlarını kontrol et.",
    };
  }
  return { ok: true };
}
