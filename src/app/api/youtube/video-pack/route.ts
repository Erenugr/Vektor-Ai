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

interface NormalizedRawPack {
  title: string;
  thumbnailText: string;
  thumbnailPrompt: string;
  hooks: string[];
  scenes: Array<{
    beat: string;
    durationSec: number;
    narration: string;
    onScreenText: string;
    visualPrompt: string;
  }>;
  seo: {
    description: string;
    tags: string[];
    targetQueries: string[];
  };
}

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

function stripTrailingCommas(jsonText: string): string {
  return jsonText.replace(/,\s*([}\]])/g, "$1");
}

function tryParseJsonCandidate(candidate: string): unknown | null {
  const trimmed = candidate.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      return JSON.parse(stripTrailingCommas(trimmed));
    } catch {
      return null;
    }
  }
}

function extractJsonObject(raw: string): unknown {
  // Remove any reasoning <think>...</think> blocks before parsing JSON
  const withoutThink = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, "")
    .trim();

  // 1. Check fenced ```json ... ``` blocks first
  const fenceMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    const parsedFence = tryParseJsonCandidate(fenceMatch[1]);
    if (parsedFence && typeof parsedFence === "object") {
      return parsedFence;
    }
  }

  // 2. Direct parse
  const direct = tryParseJsonCandidate(withoutThink);
  if (direct && typeof direct === "object") {
    return direct;
  }

  // 3. Substring from outermost { ... }
  const first = withoutThink.indexOf("{");
  const last = withoutThink.lastIndexOf("}");
  if (first !== -1 && last > first) {
    const sliced = tryParseJsonCandidate(withoutThink.slice(first, last + 1));
    if (sliced && typeof sliced === "object") {
      return sliced;
    }
  }

  throw new Error("Model geçerli JSON üretemedi.");
}

function pickString(
  obj: Record<string, unknown>,
  keys: string[],
  fallback = ""
): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }
  return fallback;
}

function coerceDuration(val: unknown, fallback = 6): number {
  if (typeof val === "number" && Number.isFinite(val)) {
    return Math.max(4, Math.min(20, Math.round(val)));
  }
  if (typeof val === "string") {
    const match = val.match(/\d+(\.\d+)?/);
    if (match) {
      const n = Number(match[0]);
      if (Number.isFinite(n)) {
        return Math.max(4, Math.min(20, Math.round(n)));
      }
    }
  }
  return fallback;
}

function coerceStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object") {
          const rec = item as Record<string, unknown>;
          return pickString(rec, [
            "hook",
            "text",
            "line",
            "content",
            "title",
            "query",
            "tag",
          ]);
        }
        return "";
      })
      .filter(Boolean);
  }
  if (typeof val === "string" && val.trim()) {
    return val
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeRawPack(
  raw: unknown,
  opts: {
    topic: string;
    format: "shorts" | "landscape";
    styleSuffix: string;
    sceneCount: number;
  }
): NormalizedRawPack | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const rawScenes = Array.isArray(obj.scenes)
    ? obj.scenes
    : Array.isArray(obj.script)
      ? obj.script
      : Array.isArray(obj.segments)
        ? obj.segments
        : [];

  const defaultDur = opts.format === "shorts" ? 6 : 8;
  const scenes: NormalizedRawPack["scenes"] = [];

  for (let i = 0; i < rawScenes.length && scenes.length < opts.sceneCount; i++) {
    const entry = rawScenes[i];
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;

    const narration = pickString(rec, [
      "narration",
      "voiceover",
      "voice_over",
      "script",
      "text",
      "spokenText",
      "spoken_text",
      "dialog",
    ]);
    const onScreenText = pickString(
      rec,
      [
        "onScreenText",
        "on_screen_text",
        "caption",
        "subtitle",
        "screenText",
        "screen_text",
        "overlay",
      ],
      narration
        ? narration.split(/\s+/).slice(0, 5).join(" ")
        : ""
    );

    if (!narration && !onScreenText) continue;

    const beat = pickString(
      rec,
      ["beat", "label", "stage", "section", "title", "name"],
      i === 0 ? "Kanca" : `Sahne ${scenes.length + 1}`
    );

    const visualPrompt = pickString(
      rec,
      [
        "visualPrompt",
        "visual_prompt",
        "imagePrompt",
        "image_prompt",
        "prompt",
        "visual",
        "broll",
      ],
      `Cinematic high-detail visual depicting ${opts.topic}, dramatic lighting, no text${opts.styleSuffix ? `, ${opts.styleSuffix}` : ""}`
    );

    const durationSec = coerceDuration(
      rec.durationSec ?? rec.duration_sec ?? rec.duration ?? rec.seconds,
      defaultDur
    );

    scenes.push({
      beat,
      durationSec,
      narration: narration || onScreenText,
      onScreenText: onScreenText || narration.split(/\s+/).slice(0, 5).join(" "),
      visualPrompt,
    });
  }

  if (scenes.length < 2) {
    return null;
  }

  const title = pickString(
    obj,
    ["title", "videoTitle", "video_title"],
    opts.topic.slice(0, 56)
  );
  const thumbnailText = pickString(
    obj,
    ["thumbnailText", "thumbnail_text", "thumbText", "thumb_text", "coverText"],
    title.split(/\s+/).slice(0, 3).join(" ").toUpperCase()
  );
  const thumbnailPrompt = pickString(
    obj,
    ["thumbnailPrompt", "thumbnail_prompt", "thumbPrompt", "coverPrompt"],
    scenes[0].visualPrompt
  );

  let hooks = coerceStringArray(obj.hooks ?? obj.openingHooks ?? obj.opening_hooks)
    .filter((h) => h.length >= 4)
    .slice(0, 6);

  if (hooks.length === 0) {
    hooks = [scenes[0].narration];
  }

  const seoObj =
    obj.seo && typeof obj.seo === "object"
      ? (obj.seo as Record<string, unknown>)
      : {};

  const description = pickString(
    seoObj,
    ["description", "summary"],
    pickString(obj, ["description"], `${title} — ${scenes[0].narration}`)
  );

  const tags = coerceStringArray(seoObj.tags ?? obj.tags).slice(0, 15);
  const targetQueries = coerceStringArray(
    seoObj.targetQueries ?? seoObj.target_queries ?? obj.targetQueries
  ).slice(0, 5);

  return {
    title,
    thumbnailText,
    thumbnailPrompt,
    hooks,
    scenes,
    seo: {
      description,
      tags: tags.length > 0 ? tags : [opts.topic.slice(0, 32), "video", "vektor"],
      targetQueries: targetQueries.length > 0 ? targetQueries : [title],
    },
  };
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

    const systemPrompt = `You are the Vektor Video AI Producer inside Vektor AI.
Return ONLY valid raw JSON matching the exact schema requested — no markdown code fences, no commentary before or after JSON.
Production rules:
- Title MUST be <= 58 characters, contain a concrete number or specific angle, and avoid vague hype words ("amazing", "inanılmaz", "efsane").
- thumbnailText MUST be 2-3 punchy uppercase words that DO NOT repeat words from the title.
- Write 5 distinct opening hooks using different formulas from: ${formulaNames}. Each hook should be 9-22 words, directly address the viewer, create a curiosity gap, and NEVER start with "Merhaba arkadaşlar" or "Hey guys".
- Every scene MUST have:
  - "beat": short label (e.g. "Kanca", "Gerilim", "Kanıt", "Doruk", "Kapanış")
  - "durationSec": integer between ${format === "shorts" ? "5 and 8" : "6 and 10"}
  - "narration": crisp spoken voiceover in ${langLabel} (natural spoken rhythm, ~15-28 words per scene)
  - "onScreenText": short high-impact kinetic subtitle in ${langLabel} (3-7 words max)
  - "visualPrompt": vivid ENGLISH image generation prompt describing composition, lighting, colors, no text in image${style.promptSuffix ? `, incorporating style: ${style.promptSuffix}` : ""}
- "thumbnailPrompt": vivid ENGLISH visual prompt for a high-CTR video thumbnail background (dramatic subject, high contrast, no text inside image).
${voiceProfile?.trim() ? `\nCreator Voice Profile:\n${voiceProfile.trim()}\n` : ""}`;

    const userPrompt = `Create a complete ${sceneCount}-scene ${aspectHint} video production package in ${langLabel} about:
"${topic}"

Return ONLY this exact JSON structure:
{
  "title": "...",
  "thumbnailText": "2-3 WORDS",
  "thumbnailPrompt": "detailed English image prompt without text",
  "hooks": ["hook 1", "hook 2", "hook 3", "hook 4", "hook 5"],
  "scenes": [
    {
      "beat": "Kanca",
      "durationSec": 6,
      "narration": "...",
      "onScreenText": "...",
      "visualPrompt": "detailed English image prompt without text"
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
      isProviderConfigured("google") ? "gemini-3.1-flash-lite" : null,
      isProviderConfigured("groq") ? "groq-qwen3.8-27b" : null,
      isProviderConfigured("groq") ? "groq-gpt-oss-120b" : null,
      isProviderConfigured("openrouter") ? "or-nemotron-3.5-lightning" : null,
    ].filter((m): m is string => Boolean(m));

    let pack: NormalizedRawPack | null = null;
    let usedModelName = "";
    let lastError: unknown = null;

    for (const candidateId of [...new Set(preferredModels)]) {
      try {
        const { config, model } = resolveLanguageModel(candidateId);
        const res = await generateText({
          model,
          system: systemPrompt,
          prompt: userPrompt,
          temperature: 0.65,
          maxOutputTokens: 8192,
          abortSignal: AbortSignal.timeout(22_000),
        });
        const text = res.text.trim();
        if (!text) continue;

        const parsedJson = extractJsonObject(text);
        const normalized = normalizeRawPack(parsedJson, {
          topic,
          format,
          styleSuffix: style.promptSuffix,
          sceneCount,
        });

        if (normalized) {
          pack = normalized;
          usedModelName = config.name;
          break;
        }
        lastError = new Error("Model eksik sahne formatı döndürdü.");
      } catch (err) {
        lastError = err;
      }
    }

    if (!pack) {
      return NextResponse.json(
        {
          error:
            lastError instanceof Error &&
            (lastError.message.includes("JSON") ||
              lastError.message.includes("sahne"))
              ? "Video senaryosu oluşturulamadı. Lütfen tekrar dene veya konuyu biraz daha netleştir."
              : formatProviderErrorTR(
                  lastError ?? new Error("Video paketi üretilemedi.")
                ),
        },
        { status: 502, headers: rateHeaders }
      );
    }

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
