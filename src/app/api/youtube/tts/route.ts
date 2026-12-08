import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildRateLimitHeaders,
  enforceRateLimit,
  isAuthRequired,
  recordUsageMetric,
} from "@/lib/rate-limit/upstash";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const maxDuration = 60;

export const TTS_VOICES = [
  { id: "Kore", label: "Vektor Aria", style: "Net & Profesyonel (Kadın)" },
  { id: "Puck", label: "Vektor Atlas", style: "Enerjik & Akıcı (Erkek)" },
  { id: "Charon", label: "Vektor Bariton", style: "Derin Belgesel (Erkek)" },
  { id: "Aoede", label: "Vektor Mira", style: "Sıcak Hikâye Anlatıcı (Kadın)" },
  { id: "Fenrir", label: "Vektor Titan", style: "Güçlü & Dinamik (Erkek)" },
  { id: "Zephyr", label: "Vektor Nova", style: "Modern & Hızlı (Kadın)" },
] as const;

const VOICE_IDS = TTS_VOICES.map((v) => v.id) as [string, ...string[]];

const ttsRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(2, "Seslendirme metni çok kısa.")
    .max(2500, "Tek sahne seslendirmesi en fazla 2500 karakter olabilir."),
  voice: z.enum(VOICE_IDS).default("Kore"),
  tone: z.string().max(120).optional(),
});

function pcm16ToWavBuffer(pcmData: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]);
}

function parseSampleRate(mimeType: string): number {
  const match = mimeType.match(/rate=(\d+)/i);
  const parsed = match ? Number(match[1]) : 24000;
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000
    ? parsed
    : 24000;
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "Vektor Voice servisi şu an yapılandırılmamış." },
        { status: 503 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = ttsRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Geçersiz seslendirme isteği.",
        },
        { status: 400 }
      );
    }

    let authUserId: string | null = null;
    try {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        authUserId = user?.id ?? null;
      }
    } catch {
      authUserId = null;
    }

    if (isAuthRequired() && !authUserId) {
      return NextResponse.json(
        { error: "Seslendirme üretmek için lütfen giriş yap." },
        { status: 401 }
      );
    }

    const rateLimit = await enforceRateLimit("chat", request, authUserId);
    const rateHeaders = buildRateLimitHeaders(rateLimit);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `İstek limitine ulaştın. ${rateLimit.retryAfterSeconds} saniye sonra tekrar dene.`,
        },
        { status: 429, headers: rateHeaders }
      );
    }

    const { text, voice, tone } = parsed.data;
    const spokenPrompt = tone?.trim()
      ? `Read the following narration aloud in a ${tone.trim()} YouTube narrator style. Do not add extra words:\n\n${text}`
      : text;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${apiKey}`;

    const cfRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: spokenPrompt }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
      }),
      signal: AbortSignal.timeout(45_000),
    });

    const data = (await cfRes.json().catch(() => null)) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
          }>;
        };
      }>;
      error?: { message?: string };
    } | null;

    if (!cfRes.ok) {
      if (cfRes.status === 429) {
        return NextResponse.json(
          {
            error:
              "Vektor Voice servisi şu an geçici olarak yoğun. Birkaç saniye sonra tekrar dene.",
          },
          { status: 429, headers: rateHeaders }
        );
      }
      return NextResponse.json(
        { error: "Seslendirme üretilemedi. Lütfen birkaç saniye sonra tekrar dene." },
        { status: 502, headers: rateHeaders }
      );
    }

    const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) {
      return NextResponse.json(
        { error: "Ses modeli boş yanıt döndürdü. Lütfen tekrar dene." },
        { status: 502, headers: rateHeaders }
      );
    }

    const mimeType = inline.mimeType ?? "audio/L16;codec=pcm;rate=24000";
    const rawBytes = Buffer.from(inline.data, "base64");

    let finalMime = mimeType;
    let finalBytes: Buffer = rawBytes;
    let durationSec = 5;

    if (mimeType.toLowerCase().includes("pcm") || mimeType.toLowerCase().includes("l16")) {
      const sampleRate = parseSampleRate(mimeType);
      finalBytes = pcm16ToWavBuffer(rawBytes, sampleRate, 1);
      finalMime = "audio/wav";
      // 16-bit mono = 2 bytes per sample
      durationSec = Number((rawBytes.length / (sampleRate * 2)).toFixed(2));
    }

    void recordUsageMetric("chat", request, authUserId);

    return NextResponse.json(
      {
        audioUrl: `data:${finalMime};base64,${finalBytes.toString("base64")}`,
        mimeType: finalMime,
        durationSec: Math.max(1.5, durationSec),
        voice,
      },
      { headers: rateHeaders }
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Bilinmeyen hata";
    return NextResponse.json(
      { error: `Seslendirme hatası: ${msg}` },
      { status: 500 }
    );
  }
}
