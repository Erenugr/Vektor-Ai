import { streamText } from "ai";
import { z } from "zod";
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
import { HOOK_FORMULAS, HOOK_RULES_TR } from "@/lib/youtube/hooks";
import { getYouTubeSkill } from "@/lib/youtube/skills";

export const maxDuration = 60;

const skillRequestSchema = z.object({
  skillId: z.string().min(2).max(40),
  input: z
    .string()
    .trim()
    .min(3, "Lütfen analiz veya üretim için içerik gir.")
    .max(20_000),
  voiceProfile: z.string().max(3000).optional(),
  modelId: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = skillRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return Response.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Geçersiz YouTube skill isteği.",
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
      return Response.json(
        { error: "Vektor Video araçlarını kullanmak için lütfen giriş yap." },
        { status: 401 }
      );
    }

    const rateLimit = await enforceRateLimit("chat", request, authUserId);
    const rateHeaders = buildRateLimitHeaders(rateLimit);

    if (!rateLimit.allowed) {
      return Response.json(
        {
          error:
            rateLimit.reason === "global_daily_cap"
              ? "Günlük sistem kotasına ulaşıldı. Kota gece yarısı (UTC) yenilenir."
              : `İstek limitine ulaştın (${rateLimit.limit} / ${rateLimit.windowLabel}). ${rateLimit.retryAfterSeconds} saniye sonra tekrar dene.`,
        },
        { status: 429, headers: rateHeaders }
      );
    }

    const { skillId, input, voiceProfile, modelId } = parsed.data;
    const skill = getYouTubeSkill(skillId);

    const chosenModelId =
      modelId ||
      (isProviderConfigured("google")
        ? "gemini-3.1-flash-lite"
        : isProviderConfigured("groq")
          ? "groq-qwen3.8-27b"
          : "or-nemotron-3.5-lightning");

    const { config, model } = resolveLanguageModel(chosenModelId);

    const needsHooksRef =
      skill.id === "yt-script" ||
      skill.id === "yt-shorts" ||
      skill.id === "yt-viral";

    const hooksBlock = needsHooksRef
      ? `\n\nReferans 21 Kanca Formülü:\n${HOOK_FORMULAS.map((f) => `- ${f.nameTr} (${f.name}): ${f.shapeTr}`).join("\n")}\n\nKanca Kuralları:\n${HOOK_RULES_TR.map((r) => `- ${r}`).join("\n")}`
      : "";

    const voiceBlock = voiceProfile?.trim()
      ? `\n\nKullanıcının Kanal Sesi Profili (voice.md):\n${voiceProfile.trim()}`
      : "";

    const system = `${skill.systemPrompt}${hooksBlock}${voiceBlock}\n\nYanıtını açık, akıcı ve doğrudan kopyalanabilir Türkçe Markdown formatında yaz.`;

    void recordUsageMetric("chat", request, authUserId);

    const result = streamText({
      model,
      system,
      prompt: input,
    });

    return result.toTextStreamResponse({
      headers: {
        "X-Vektor-Model": config.id,
        ...rateHeaders,
      },
    });
  } catch (error) {
    return Response.json(
      { error: formatProviderErrorTR(error) },
      { status: 500 }
    );
  }
}
