import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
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
export const runtime = "nodejs";

export const TTS_VOICES = [
  { id: "Kore", label: "Vektor Aria", style: "Net & Profesyonel (Kadın)" },
  { id: "Puck", label: "Vektor Atlas", style: "Enerjik & Akıcı (Erkek)" },
  { id: "Charon", label: "Vektor Bariton", style: "Derin Belgesel (Erkek)" },
  { id: "Aoede", label: "Vektor Mira", style: "Sıcak Hikâye Anlatıcı (Kadın)" },
  { id: "Fenrir", label: "Vektor Titan", style: "Güçlü & Dinamik (Erkek)" },
  { id: "Zephyr", label: "Vektor Nova", style: "Modern & Hızlı (Kadın)" },
] as const;

type VoiceId = (typeof TTS_VOICES)[number]["id"];
const VOICE_IDS = TTS_VOICES.map((v) => v.id) as [VoiceId, ...VoiceId[]];

interface VoiceProfile {
  gender: "female" | "male";
  elevenLabsId: string;
  edgeTr: { voice: string; rate: string; pitch: string };
  edgeEn: { voice: string; rate: string; pitch: string };
}

const VOICE_PROFILES: Record<VoiceId, VoiceProfile> = {
  Kore: {
    gender: "female",
    elevenLabsId: "EXAVITQu4vr4xnSDxMaL", // Sarah — clear, professional female
    edgeTr: { voice: "tr-TR-EmelNeural", rate: "+4%", pitch: "+0Hz" },
    edgeEn: { voice: "en-US-AvaNeural", rate: "+2%", pitch: "+0Hz" },
  },
  Puck: {
    gender: "male",
    elevenLabsId: "TX3LPaxmHKxFdv7VOQHJ", // Liam — energetic male
    edgeTr: { voice: "tr-TR-AhmetNeural", rate: "+10%", pitch: "+4Hz" },
    edgeEn: { voice: "en-US-AndrewNeural", rate: "+8%", pitch: "+3Hz" },
  },
  Charon: {
    gender: "male",
    elevenLabsId: "nPczCjzI2devNBz1zQrb", // Brian — deep documentary male
    edgeTr: { voice: "tr-TR-AhmetNeural", rate: "-4%", pitch: "-10Hz" },
    edgeEn: { voice: "en-US-BrianNeural", rate: "-4%", pitch: "-6Hz" },
  },
  Aoede: {
    gender: "female",
    elevenLabsId: "Xb7hH8MSUJpSbSDYk0k2", // Alice — warm storyteller female
    edgeTr: { voice: "tr-TR-EmelNeural", rate: "-3%", pitch: "-5Hz" },
    edgeEn: { voice: "en-US-EmmaNeural", rate: "-2%", pitch: "-3Hz" },
  },
  Fenrir: {
    gender: "male",
    elevenLabsId: "pqHfZKP75CvOlQylNhV4", // Bill — strong authoritative male
    edgeTr: { voice: "tr-TR-AhmetNeural", rate: "+4%", pitch: "-6Hz" },
    edgeEn: { voice: "en-US-ChristopherNeural", rate: "+3%", pitch: "-5Hz" },
  },
  Zephyr: {
    gender: "female",
    elevenLabsId: "cgSgspJ2msm6clMCkdW9", // Jessica — modern fast female
    edgeTr: { voice: "tr-TR-EmelNeural", rate: "+12%", pitch: "+5Hz" },
    edgeEn: { voice: "en-US-JennyNeural", rate: "+10%", pitch: "+4Hz" },
  },
};

const ttsRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(2, "Seslendirme metni çok kısa.")
    .max(2500, "Tek sahne seslendirmesi en fazla 2500 karakter olabilir."),
  voice: z.enum(VOICE_IDS).default("Kore"),
  language: z.enum(["tr", "en"]).optional(),
  tone: z.string().max(120).optional(),
});

interface SynthesisOutput {
  audioBytes: Buffer;
  mimeType: string;
  durationSec: number;
  engine: "vektor-hd" | "vektor-neural" | "vektor-fallback";
}

function detectLanguage(text: string, explicit?: "tr" | "en"): "tr" | "en" {
  if (explicit) return explicit;
  if (/[çğıöşüÇĞİÖŞÜ]/.test(text)) return "tr";
  if (/\b(ve|bir|bu|için|ile|ama|çok|nasıl|neden|olan|gibi|daha)\b/i.test(text)) {
    return "tr";
  }
  if (/\b(the|and|this|with|from|that|your|into|about|have)\b/i.test(text)) {
    return "en";
  }
  return "tr";
}

function estimateMp3DurationSec(buf: Buffer, kbps: number): number {
  let offset = 0;
  // Skip ID3v2 tag header if present
  if (
    buf.length >= 10 &&
    buf[0] === 0x49 &&
    buf[1] === 0x44 &&
    buf[2] === 0x33
  ) {
    const tagSize =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    offset = Math.min(buf.length, 10 + tagSize);
  }
  const audioPayloadBytes = Math.max(0, buf.length - offset);
  const bytesPerSec = (kbps * 1000) / 8;
  return Number(Math.max(1.5, audioPayloadBytes / bytesPerSec).toFixed(2));
}

function pcm16ToWavBuffer(
  pcmData: Buffer,
  sampleRate = 24000,
  channels = 1
): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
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

// Cache ElevenLabs account voices (10 min) so newer accounts auto-resolve voice IDs
let cachedElevenVoices: {
  expiresAt: number;
  voices: Array<{ voice_id: string; gender: string }>;
} | null = null;

async function resolveAccountElevenVoice(
  apiKey: string,
  preferredGender: "female" | "male"
): Promise<string | null> {
  if (cachedElevenVoices && Date.now() < cachedElevenVoices.expiresAt) {
    const match = cachedElevenVoices.voices.find(
      (v) => v.gender === preferredGender
    );
    return match?.voice_id ?? cachedElevenVoices.voices[0]?.voice_id ?? null;
  }

  try {
    const res = await fetch("https://api.elevenlabs.io/v1/voices", {
      headers: { "xi-api-key": apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      voices?: Array<{
        voice_id?: string;
        labels?: { gender?: string };
      }>;
    };
    const list = (data.voices ?? [])
      .filter((v): v is { voice_id: string; labels?: { gender?: string } } =>
        Boolean(v.voice_id)
      )
      .map((v) => ({
        voice_id: v.voice_id,
        gender: (v.labels?.gender ?? "").toLowerCase(),
      }));

    if (list.length === 0) return null;
    cachedElevenVoices = {
      expiresAt: Date.now() + 10 * 60_000,
      voices: list,
    };
    const match = list.find((v) => v.gender === preferredGender);
    return match?.voice_id ?? list[0].voice_id;
  } catch {
    return null;
  }
}

async function synthesizeWithElevenLabs(
  text: string,
  voice: VoiceId,
  lang: "tr" | "en"
): Promise<SynthesisOutput | null> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) return null;

  const profile = VOICE_PROFILES[voice];
  const modelId =
    process.env.ELEVENLABS_MODEL_ID?.trim() || "eleven_flash_v2_5";
  const customVoiceOverride = process.env.ELEVENLABS_VOICE_ID?.trim();
  let targetVoiceId = customVoiceOverride || profile.elevenLabsId;

  const callOnce = async (voiceIdToUse: string) =>
    fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceIdToUse)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: modelId,
          language_code: lang,
          voice_settings: {
            stability: 0.48,
            similarity_boost: 0.78,
            style: 0.2,
            use_speaker_boost: true,
          },
        }),
        signal: AbortSignal.timeout(25_000),
      }
    );

  try {
    let res = await callOnce(targetVoiceId);

    // Newer ElevenLabs accounts may have replaced legacy premade voice IDs:
    // automatically discover a matching voice from the user's account and retry once.
    if ((res.status === 400 || res.status === 404) && !customVoiceOverride) {
      await res.body?.cancel().catch(() => null);
      const discovered = await resolveAccountElevenVoice(
        apiKey,
        profile.gender
      );
      if (discovered && discovered !== targetVoiceId) {
        targetVoiceId = discovered;
        res = await callOnce(targetVoiceId);
      }
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => null);
      return null;
    }

    const arrayBuf = await res.arrayBuffer();
    const audioBytes = Buffer.from(arrayBuf);
    if (audioBytes.length < 512) return null;

    return {
      audioBytes,
      mimeType: "audio/mpeg",
      durationSec: estimateMp3DurationSec(audioBytes, 128),
      engine: "vektor-hd",
    };
  } catch {
    return null;
  }
}

function sanitizeForSsmlText(text: string): string {
  return text
    .replace(/[<>]/g, " ")
    .replace(/&/g, " ve ")
    .replace(/\s+/g, " ")
    .trim();
}

async function synthesizeWithEdgeNeural(
  text: string,
  voice: VoiceId,
  lang: "tr" | "en"
): Promise<SynthesisOutput | null> {
  const profile = VOICE_PROFILES[voice];
  const cfg = lang === "en" ? profile.edgeEn : profile.edgeTr;
  const cleanText = sanitizeForSsmlText(text);
  if (!cleanText) return null;

  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10_000,
    synthesisTimeoutMs: 20_000,
  });

  try {
    await tts.setMetadata(
      cfg.voice,
      OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3
    );

    const { audioStream } = tts.toStream(cleanText, {
      rate: cfg.rate,
      pitch: cfg.pitch,
    });

    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }

    const audioBytes = Buffer.concat(chunks);
    if (audioBytes.length < 512) return null;

    return {
      audioBytes,
      mimeType: "audio/mpeg",
      durationSec: estimateMp3DurationSec(audioBytes, 96),
      engine: "vektor-neural",
    };
  } catch {
    return null;
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore socket close error
    }
  }
}

async function synthesizeWithGeminiFallback(
  text: string,
  voice: VoiceId,
  tone?: string
): Promise<SynthesisOutput | null> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (!apiKey) return null;

  const spokenPrompt = tone?.trim()
    ? `Read the following narration aloud in a ${tone.trim()} narrator style. Do not add extra words:\n\n${text}`
    : text;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${apiKey}`;

  try {
    const res = await fetch(endpoint, {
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
      signal: AbortSignal.timeout(18_000),
    });

    if (!res.ok) {
      await res.body?.cancel().catch(() => null);
      return null;
    }

    const data = (await res.json().catch(() => null)) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
          }>;
        };
      }>;
    } | null;

    const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) return null;

    const mimeType = inline.mimeType ?? "audio/L16;codec=pcm;rate=24000";
    const rawBytes = Buffer.from(inline.data, "base64");

    if (
      mimeType.toLowerCase().includes("pcm") ||
      mimeType.toLowerCase().includes("l16")
    ) {
      const sampleRate = parseSampleRate(mimeType);
      const wavBytes = pcm16ToWavBuffer(rawBytes, sampleRate, 1);
      const durationSec = Number((rawBytes.length / (sampleRate * 2)).toFixed(2));
      return {
        audioBytes: wavBytes,
        mimeType: "audio/wav",
        durationSec: Math.max(1.5, durationSec),
        engine: "vektor-fallback",
      };
    }

    return {
      audioBytes: rawBytes,
      mimeType,
      durationSec: 5,
      engine: "vektor-fallback",
    };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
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

    const { text, voice, language, tone } = parsed.data;
    const resolvedLang = detectLanguage(text, language);

    // 3-Tier Vektor Voice Engine:
    // 1. ElevenLabs HD (when ELEVENLABS_API_KEY is configured)
    // 2. Unlimited Edge Neural Turkish/English TTS (~800ms, 0 quota wall)
    // 3. Emergency fallback TTS
    const synthesized =
      (await synthesizeWithElevenLabs(text, voice, resolvedLang)) ??
      (await synthesizeWithEdgeNeural(text, voice, resolvedLang)) ??
      (await synthesizeWithGeminiFallback(text, voice, tone));

    if (!synthesized) {
      return NextResponse.json(
        {
          error:
            "Vektor Voice servisine şu an ulaşılamıyor. Lütfen birkaç saniye sonra tekrar dene.",
        },
        { status: 502, headers: rateHeaders }
      );
    }

    void recordUsageMetric("chat", request, authUserId);

    return NextResponse.json(
      {
        audioUrl: `data:${synthesized.mimeType};base64,${synthesized.audioBytes.toString("base64")}`,
        mimeType: synthesized.mimeType,
        durationSec: synthesized.durationSec,
        voice,
        engine: synthesized.engine,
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
