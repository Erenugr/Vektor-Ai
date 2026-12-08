import { generateText } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getImageStyleOption } from "@/lib/ai/image-models";
import {
  formatProviderErrorTR,
  isProviderConfigured,
  resolveLanguageModel,
} from "@/lib/ai/providers";
import {
  buildRateLimitHeaders,
  enforceRateLimit,
  isAuthRequired,
  recordUsageMetric,
} from "@/lib/rate-limit/upstash";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  formatMmSs,
  lintTitleAndThumb,
  scoreHook,
  type HookScoreResult,
  type TitleLintResult,
} from "@/lib/youtube/analyzers";
import { HOOK_FORMULAS } from "@/lib/youtube/hooks";

export const maxDuration = 60;

const requestSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(3, "Lütfen en az 3 karakterlik bir video konusu yaz.")
    .max(600),
  format: z.enum(["shorts", "landscape"]).default("shorts"),
  language: z.enum(["tr", "en"]).default("tr"),
  styleId: z
    .enum([
      "none",
      "photorealistic",
      "cinematic",
      "digital-art",
      "3d-render",
      "minimalist",
      "cyberpunk",
    ])
    .default("cinematic"),
  sceneCount: z.number().int().min(3).max(12).default(5),
  voiceProfile: z.string().max(2500).optional(),
  modelId: z.string().max(120).optional(),
});

const sceneSchema = z.object({
  beat: z.string().min(1),
  durationSec: z.number().min(3).max(30),
  narration: z.string().min(1),
  onScreenText: z.string().min(1),
  visualPrompt: z.string().min(5),
});

const rawPackSchema = z.object({
  title: z.string().min(3),
  thumbnailText: z.string().min(1),
  thumbnailPrompt: z.string().min(5),
  hooks: z.array(z.string().min(4)).min(3).max(6),
  scenes: z.array(sceneSchema).min(3).max(12),
  seo: z.object({
    description: z.string().min(10),
    tags: z.array(z.string()).min(3).max(15),
    targetQueries: z.array(z.string()).min(1).max(5),
  }),
});

export interface VideoScene {
  id: string;
  index: number;
  beat: string;
  durationSec: number;
  narration: string;
  onScreenText: string;
  visualPrompt: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
}

export interface VideoPackResponse {
  id: string;
  topic: string;
  format: "shorts" | "landscape";
  language: "tr" | "en";
  styleId: string;
  title: string;
  thumbnailText: string;
  thumbnailPrompt: string;
  thumbnailUrl?: string;
  titleLint: TitleLintResult;
  hooks: HookScoreResult[];
  scenes: VideoScene[];
  totalDurationSec: number;
  chapters: Array<{ label: string; title: string; startSec: number }>;
  seo: {
    description: string;
    tags: string[];
    targetQueries: string[];
  };
  modelUsed: string;
  createdAt: string;
}

function extractJsonObject(raw: string): unknown {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first !== -1 && last > first) {
      return JSON.parse(cleaned.slice(first, last + 1));
    }
    throw new Error("Model geçerli JSON üretemedi.");
  }
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = requestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Geçersiz video üretim isteği.",
        },
        { status: 400 }
      );
    }

    // Auth + Upstash Redis rate limit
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
        { error: "Video üreticisini kullanmak için lütfen giriş yap." },
        { status: 401 }
      );
    }

    const rateLimit = await enforceRateLimit("chat", request, authUserId);
    const rateHeaders = buildRateLimitHeaders(rateLimit);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error:
            rateLimit.reason === "global_daily_cap"
              ? "Günlük sistem kotasına ulaşıldı. Kota gece yarısı (UTC) yenilenir."
              : `İstek limitine ulaştın (${rateLimit.limit} / ${rateLimit.windowLabel}). ${rateLimit.retryAfterSeconds} saniye sonra tekrar dene.`,
        },
        { status: 429, headers: rateHeaders }
      );
    }

    const {
      topic,
      format,
      language,
      styleId,
      sceneCount,
      voiceProfile,
      modelId,
    } = parsed.data;

    const style = getImageStyleOption(styleId);
    const langLabel = language === "tr" ? "Turkish (Türkçe)" : "English";
    const aspectHint =
      format === "shorts"
        ? "vertical 9:16 portrait YouTube Shorts (fast-paced, 5-8s per scene)"
        : "horizontal 16:9 widescreen YouTube video (cinematic pacing, 6-10s per scene)";

    const formulaNames = HOOK_FORMULAS.slice(0, 12)
      .map((f) => f.name)
      .join(", ");

    const systemPrompt = `You are the Vektor AI YouTube Video Producer powered by YouTube Agent Skill.
Return ONLY valid raw JSON matching the exact schema requested — no markdown code fences, no commentary before or after JSON.
Rules from youtube-agent-skill:
- Title MUST be <= 58 characters, contain a concrete number or specific angle, and avoid vague hype words ("amazing", "inanılmaz", "efsane").
- thumbnailText MUST be 2-3 punchy uppercase words that DO NOT repeat words from the title.
- Write 5 distinct opening hooks using different formulas from: ${formulaNames}. Each hook should be 9-22 words, directly address the viewer, create a curiosity gap, and NEVER start with "Merhaba arkadaşlar" or "Hey guys".
- Every scene MUST have:
  - "beat": short label (e.g. "Kanca", "Gerilim", "Kanıt", "Doruk", "Kapanış")
  - "durationSec": integer between ${format === "shorts" ? "5 and 8" : "6 and 10"}
  - "narration": crisp spoken voiceover in ${langLabel} (natural spoken rhythm, ~15-28 words per scene)
  - "onScreenText": short high-impact kinetic subtitle in ${langLabel} (3-7 words max)
  - "visualPrompt": vivid ENGLISH image generation prompt for FLUX describing composition, lighting, colors, no text in image${style.promptSuffix ? `, incorporating style: ${style.promptSuffix}` : ""}
- "thumbnailPrompt": vivid ENGLISH visual prompt for a high-CTR YouTube thumbnail background (dramatic subject, high contrast, no text inside image).
${voiceProfile?.trim() ? `\nCreator Voice Profile (voice.md):\n${voiceProfile.trim()}\n` : ""}`;

    const userPrompt = `Create a complete ${sceneCount}-scene ${aspectHint} YouTube video production package in ${langLabel} about:
"${topic}"

Return ONLY this exact JSON structure:
{
  "title": "...",
  "thumbnailText": "2-3 WORDS",
  "thumbnailPrompt": "detailed English FLUX prompt without text",
  "hooks": ["hook 1", "hook 2", "hook 3", "hook 4", "hook 5"],
  "scenes": [
    {
      "beat": "Kanca",
      "durationSec": 6,
      "narration": "...",
      "onScreenText": "...",
      "visualPrompt": "detailed English FLUX prompt without text"
    }
  ],
  "seo": {
    "description": "2-3 sentence SEO description with hashtags",
    "tags": ["tag1", "tag2", "tag3", "tag4", "tag5", "tag6"],
    "targetQueries": ["search query 1", "search query 2", "search query 3"]
  }
}`;

    const preferredModels = [
      modelId,
      isProviderConfigured("groq") ? "groq-qwen3.8-27b" : null,
      isProviderConfigured("google") ? "gemini-3.1-flash-lite" : null,
      isProviderConfigured("openrouter") ? "or-nemotron-3.5-lightning" : null,
    ].filter((m): m is string => Boolean(m));

    let rawJsonText = "";
    let usedModelName = "";
    let lastError: unknown = null;

    for (const candidateId of [...new Set(preferredModels)]) {
      try {
        const { config, model } = resolveLanguageModel(candidateId);
        const res = await generateText({
          model,
          system: systemPrompt,
          prompt: userPrompt,
          maxOutputTokens: 4800,
          abortSignal: AbortSignal.timeout(50_000),
        });
        if (res.text.trim()) {
          rawJsonText = res.text;
          usedModelName = config.name;
          break;
        }
      } catch (err) {
        lastError = err;
      }
    }

    if (!rawJsonText) {
      return NextResponse.json(
        { error: formatProviderErrorTR(lastError ?? new Error("Video paketi üretilemedi.")) },
        { status: 502, headers: rateHeaders }
      );
    }

    const parsedJson = extractJsonObject(rawJsonText);
    const validated = rawPackSchema.safeParse(parsedJson);

    if (!validated.success) {
      return NextResponse.json(
        {
          error:
            "AI yanıtı beklenen sahne formatına uymadı. Lütfen tekrar dene.",
        },
        { status: 502, headers: rateHeaders }
      );
    }

    const pack = validated.data;

    // Score hooks with hookscore.ts & lint title/thumb with title.ts
    const scoredHooks = pack.hooks
      .map((h) => scoreHook(h))
      .sort((a, b) => b.verdict - a.verdict);

    const titleLint = lintTitleAndThumb(pack.title, pack.thumbnailText);

    // Build scenes + validated chapters
    let cursorSec = 0;
    const scenes: VideoScene[] = [];
    const chapters: Array<{ label: string; title: string; startSec: number }> =
      [];

    pack.scenes.slice(0, sceneCount).forEach((s, idx) => {
      const dur = Math.max(4, Math.min(18, Math.round(s.durationSec)));
      chapters.push({
        label: formatMmSs(cursorSec),
        title: s.beat,
        startSec: cursorSec,
      });
      scenes.push({
        id: crypto.randomUUID(),
        index: idx + 1,
        beat: s.beat,
        durationSec: dur,
        narration: s.narration.trim(),
        onScreenText: s.onScreenText.trim(),
        visualPrompt: s.visualPrompt.trim(),
      });
      cursorSec += dur;
    });

    void recordUsageMetric("chat", request, authUserId);

    const responsePayload: VideoPackResponse = {
      id: crypto.randomUUID(),
      topic,
      format,
      language,
      styleId,
      title: pack.title.trim(),
      thumbnailText: pack.thumbnailText.trim(),
      thumbnailPrompt: pack.thumbnailPrompt.trim(),
      titleLint,
      hooks: scoredHooks,
      scenes,
      totalDurationSec: cursorSec,
      chapters,
      seo: {
        description: pack.seo.description.trim(),
        tags: pack.seo.tags.map((t) => t.trim()).filter(Boolean),
        targetQueries: pack.seo.targetQueries
          .map((q) => q.trim())
          .filter(Boolean),
      },
      modelUsed: usedModelName,
      createdAt: new Date().toISOString(),
    };

    return NextResponse.json(responsePayload, { headers: rateHeaders });
  } catch (error) {
    return NextResponse.json(
      { error: formatProviderErrorTR(error) },
      { status: 500 }
    );
  }
}
