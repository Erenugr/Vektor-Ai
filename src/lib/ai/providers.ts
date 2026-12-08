import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { getModelConfig } from "@/lib/ai/models";
import type { AIModelConfig, AIProviderId } from "@/types/chat";

export function isBedrockConfigured(): boolean {
  return Boolean(
    process.env.AWS_BEARER_TOKEN_BEDROCK?.trim() ||
      (process.env.AWS_ACCESS_KEY_ID?.trim() &&
        process.env.AWS_SECRET_ACCESS_KEY?.trim())
  );
}

export function isProviderConfigured(provider: AIProviderId): boolean {
  switch (provider) {
    case "google":
      return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());
    case "groq":
      return Boolean(process.env.GROQ_API_KEY?.trim());
    case "openrouter":
      return Boolean(
        process.env.OPENROUTER_API_KEY?.trim() || isBedrockConfigured()
      );
  }
}

export function resolveLanguageModel(requestedId?: string | null): {
  config: AIModelConfig;
  model: LanguageModel;
} {
  const config = getModelConfig(requestedId);

  // Priority route: Direct Amazon Bedrock for Bedrock-capable flagship models (e.g. Amazon Ergo / Vektor Omega)
  if (config.bedrockModelId && isBedrockConfigured()) {
    const region = process.env.AWS_REGION?.trim() || "us-east-1";
    const bearerToken = process.env.AWS_BEARER_TOKEN_BEDROCK?.trim();
    const bedrock = bearerToken
      ? createAmazonBedrock({ region, apiKey: bearerToken })
      : createAmazonBedrock({
          region,
          accessKeyId: process.env.AWS_ACCESS_KEY_ID?.trim(),
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY?.trim(),
          sessionToken: process.env.AWS_SESSION_TOKEN?.trim(),
        });

    const targetBedrockId =
      config.id === "vektor-ergo-1.0"
        ? process.env.AMAZON_ERGO_BEDROCK_MODEL_ID?.trim() ||
          config.bedrockModelId
        : config.bedrockModelId;

    return {
      config,
      model: bedrock(targetBedrockId),
    };
  }

  if (config.provider === "google") {
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("Vektor Core anahtarı tanımlı değil.");
    }
    const google = createGoogleGenerativeAI({ apiKey });
    return {
      config,
      model: google(config.modelId),
    };
  }

  if (config.provider === "groq") {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("Vektor Turbo anahtarı tanımlı değil.");
    }
    const groq = createGroq({ apiKey });
    return {
      config,
      model: groq(config.modelId),
    };
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!openRouterKey) {
    throw new Error("Vektor Apex anahtarı tanımlı değil.");
  }

  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");

  const openrouter = createOpenAICompatible({
    name: "openrouter",
    apiKey: openRouterKey,
    baseURL: "https://openrouter.ai/api/v1",
    headers: {
      "HTTP-Referer": appOrigin,
      "X-Title": "Vektor AI",
    },
  });

  return {
    config,
    model: openrouter.chatModel(config.modelId),
  };
}

export function formatProviderErrorTR(error: unknown): string {
  const message =
    error instanceof Error ? error.message : String(error ?? "Bilinmeyen hata");
  const lower = message.toLowerCase();

  if (
    lower.includes("402") ||
    lower.includes("insufficient") ||
    lower.includes("credit") ||
    lower.includes("balance")
  ) {
    return "Seçili amiral gemisi modelin kullanım kredisi doldu. Üst menüden Vektor Flash, Vektor Codex veya Vektor Pulse seçebilir ya da doğrudan bulut kimlik bilgisi ekleyebilirsin.";
  }

  if (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("quota")
  ) {
    return "Seçili Vektor AI modeli şu an geçici olarak yoğun. Üst menüden başka bir Vektor modeli seçip tekrar deneyebilirsin.";
  }

  if (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api key")
  ) {
    return "Vektor AI sunucu kimlik doğrulaması başarısız oldu. Lütfen sistem yapılandırmasını kontrol et.";
  }

  if (lower.includes("timeout") || lower.includes("abort")) {
    return "Model yanıt süresi aşıldı. Tekrar deneyebilir veya Vektor Flash / Vektor Pulse modeline geçebilirsin.";
  }

  return "Yanıt üretilirken geçici bir sunucu hatası oluştu. Lütfen tekrar dene veya başka bir Vektor modeli seç.";
}
