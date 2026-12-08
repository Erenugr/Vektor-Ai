import { generateText } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAspectRatioOption,
  getImageModelConfig,
  getImageStyleOption,
} from "@/lib/ai/image-models";
import { isProviderConfigured, resolveLanguageModel } from "@/lib/ai/providers";
import {
  buildRateLimitHeaders,
  enforceRateLimit,
  isAuthRequired,
  recordUsageMetric,
} from "@/lib/rate-limit/upstash";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const generateRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(2, "Lütfen en az 2 karakterlik bir görsel tarifi yaz.")
    .max(1200),
  modelId: z.string().optional(),
  aspectRatio: z.enum(["1:1", "16:9", "9:16", "4:3"]).optional(),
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
    .optional(),
  negativePrompt: z.string().max(400).optional(),
  enhancePrompt: z.boolean().optional(),
});

function detectImageMimeType(
  bytes: Uint8Array,
  headerContentType: string
): string {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (headerContentType.startsWith("image/")) {
    return headerContentType.split(";")[0].trim();
  }
  return "image/png";
}

async function enhancePromptToEnglish(
  rawPrompt: string,
  styleSuffix: string
): Promise<string> {
  const enhancerModelId = isProviderConfigured("groq")
    ? "groq-qwen3.8-27b"
    : isProviderConfigured("google")
      ? "gemini-3.1-flash-lite"
      : null;

  if (!enhancerModelId) {
    return styleSuffix ? `${rawPrompt}, ${styleSuffix}` : rawPrompt;
  }

  try {
    const { model } = resolveLanguageModel(enhancerModelId);
    const { text } = await generateText({
      model,
      system:
        "You are an expert AI image prompt writer. Translate the user's description (often Turkish) into one vivid, concise, high-impact English image generation prompt (max 55 words). Describe subject, composition, lighting, colors, and atmosphere clearly. Output ONLY the final English prompt with no quotes, labels, or explanations.",
      prompt: styleSuffix
        ? `User request: ${rawPrompt}\nDesired visual style cues: ${styleSuffix}`
        : `User request: ${rawPrompt}`,
      maxOutputTokens: 140,
      abortSignal: AbortSignal.timeout(8000),
    });

    const cleaned = text.replace(/^["']|["']$/g, "").trim();
    if (cleaned.length >= 8) {
      return cleaned;
    }
  } catch {
    // Graceful fallback to original prompt + style suffix
  }

  return styleSuffix ? `${rawPrompt}, ${styleSuffix}` : rawPrompt;
}

export async function POST(request: Request) {
  const startedAt = Date.now();

  try {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();

    if (!accountId || !apiToken) {
      return NextResponse.json(
        {
          error:
            "Cloudflare Workers AI anahtarları (.env.local) tanımlı değil.",
        },
        { status: 503 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = generateRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Geçersiz görsel üretim isteği.",
        },
        { status: 400 }
      );
    }

    // Check auth tier + Upstash Redis rate limit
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
        { error: "Görsel Stüdyosu'nu kullanmak için lütfen giriş yap." },
        { status: 401 }
      );
    }

    const rateLimit = await enforceRateLimit("image", request, authUserId);
    const rateHeaders = buildRateLimitHeaders(rateLimit);

    if (!rateLimit.allowed) {
      const mins = Math.max(1, Math.ceil(rateLimit.retryAfterSeconds / 60));
      const message =
        rateLimit.reason === "global_daily_cap"
          ? "Günlük sistem görsel üretim kotasına ulaşıldı. Kota gece yarısı (UTC) yenilenir."
          : `Saatlik görsel üretim kotana ulaştın (${rateLimit.limit} görsel / ${rateLimit.windowLabel}). Yaklaşık ${mins} dakika sonra tekrar deneyebilirsin.${rateLimit.tier === "guest" ? " Giriş yaparak saatlik kotanı 12 görsele çıkarabilirsin." : ""}`;

      return NextResponse.json(
        { error: message },
        {
          status: 429,
          headers: rateHeaders,
        }
      );
    }

    const {
      prompt,
      modelId,
      aspectRatio: requestedRatio,
      styleId: requestedStyle,
      negativePrompt,
      enhancePrompt = true,
    } = parsed.data;

    const modelConfig = getImageModelConfig(modelId);
    const ratio = modelConfig.supportsAspectRatio
      ? getAspectRatioOption(requestedRatio)
      : getAspectRatioOption("1:1");
    const style = getImageStyleOption(requestedStyle);

    const finalPrompt = enhancePrompt
      ? await enhancePromptToEnglish(prompt, style.promptSuffix)
      : style.promptSuffix
        ? `${prompt}, ${style.promptSuffix}`
        : prompt;

    const cfEndpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${modelConfig.cfModel}`;

    let cfResponse: Response;

    if (modelConfig.requestFormat === "multipart") {
      const formData = new FormData();
      formData.append("prompt", finalPrompt);
      formData.append("width", String(ratio.width));
      formData.append("height", String(ratio.height));
      formData.append("steps", String(modelConfig.defaultSteps));

      cfResponse = await fetch(cfEndpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
        },
        body: formData,
        signal: AbortSignal.timeout(50_000),
      });
    } else {
      const jsonBody: Record<string, unknown> = {
        prompt: finalPrompt,
      };

      if (modelConfig.id === "flux-1-schnell") {
        jsonBody.steps = modelConfig.defaultSteps;
      } else if (modelConfig.id === "leonardo-phoenix-1.0") {
        jsonBody.width = ratio.width;
        jsonBody.height = ratio.height;
        jsonBody.num_steps = modelConfig.defaultSteps;
        if (negativePrompt?.trim()) {
          jsonBody.negative_prompt = negativePrompt.trim();
        }
      } else {
        jsonBody.width = ratio.width;
        jsonBody.height = ratio.height;
        jsonBody.steps = modelConfig.defaultSteps;
      }

      cfResponse = await fetch(cfEndpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(jsonBody),
        signal: AbortSignal.timeout(50_000),
      });
    }

    const contentType = (
      cfResponse.headers.get("content-type") ?? ""
    ).toLowerCase();

    if (!cfResponse.ok) {
      const errText = await cfResponse.text().catch(() => "");
      if (cfResponse.status === 429) {
        return NextResponse.json(
          {
            error:
              "Cloudflare Workers AI günlük ücretsiz kotası veya hız sınırına ulaşıldı. Biraz sonra tekrar dene.",
          },
          { status: 429, headers: rateHeaders }
        );
      }
      if (cfResponse.status === 401 || cfResponse.status === 403) {
        return NextResponse.json(
          {
            error:
              "Cloudflare Workers AI yetkisi doğrulanamadı. Token izinlerini kontrol et.",
          },
          { status: 403, headers: rateHeaders }
        );
      }
      return NextResponse.json(
        {
          error: `Görsel üretilemedi (HTTP ${cfResponse.status}). ${errText.slice(0, 140)}`,
        },
        { status: 502, headers: rateHeaders }
      );
    }

    let base64Image = "";
    let mimeType = "image/png";

    if (contentType.includes("application/json")) {
      const data = (await cfResponse.json()) as {
        success?: boolean;
        result?: { image?: string };
        errors?: Array<{ message?: string }>;
      };
      const rawB64 = data.result?.image;
      if (!rawB64) {
        const msg =
          data.errors?.[0]?.message ?? "Cloudflare boş görsel yanıtı döndürdü.";
        return NextResponse.json({ error: msg }, { status: 502 });
      }
      const bytes = Buffer.from(rawB64, "base64");
      mimeType = detectImageMimeType(bytes, "image/jpeg");
      base64Image = rawB64;
    } else {
      const arrayBuf = await cfResponse.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      if (bytes.byteLength < 64) {
        return NextResponse.json(
          { error: "Üretilen görsel verisi geçersiz görünüyor." },
          { status: 502 }
        );
      }
      mimeType = detectImageMimeType(bytes, contentType);
      base64Image = Buffer.from(bytes).toString("base64");
    }

    void recordUsageMetric("image", request, authUserId);

    return NextResponse.json(
      {
        id: crypto.randomUUID(),
        imageUrl: `data:${mimeType};base64,${base64Image}`,
        mimeType,
        prompt,
        enhancedPrompt: finalPrompt,
        modelId: modelConfig.id,
        modelName: modelConfig.name,
        aspectRatio: ratio.id,
        styleId: style.id,
        durationMs: Date.now() - startedAt,
        favorite: false,
        createdAt: new Date().toISOString(),
        quota: {
          limit: rateLimit.limit,
          remaining: rateLimit.remaining,
          reset: rateLimit.reset,
          windowLabel: rateLimit.windowLabel,
        },
      },
      { headers: rateHeaders }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Beklenmeyen sunucu hatası";
    return NextResponse.json(
      { error: `Görsel üretim hatası: ${message}` },
      { status: 500 }
    );
  }
}
