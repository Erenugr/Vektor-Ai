import type { AIModelConfig } from "@/types/chat";

export const DEFAULT_MODEL_ID = "gemini-3.1-flash-lite";
export const VISION_FALLBACK_MODEL_ID = "gemini-3.1-flash-lite";

export const AI_MODELS: AIModelConfig[] = [
  // Google AI Studio (Gemini — Multimodal: Vision + PDF)
  {
    id: "gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash-Lite",
    provider: "google",
    providerLabel: "Google Gemini",
    modelId: "gemini-3.1-flash-lite",
    tagline:
      "Günlük sohbet, görsel/PDF analizi ve hızlı Türkçe yanıtlar için dengeli varsayılan model.",
    category: "Genel",
    badge: "Varsayılan",
    contextWindow: "1M",
    isDefault: true,
    supportsVision: true,
    supportsPdf: true,
  },
  {
    id: "gemini-3-flash-preview",
    name: "Gemini 3 Flash",
    provider: "google",
    providerLabel: "Google Gemini",
    modelId: "gemini-3-flash-preview",
    tagline:
      "Karmaşık problemler, multimodal görsel/belge analizi ve derin akıl yürütme.",
    category: "Genel",
    badge: "Akıllı",
    contextWindow: "1M",
    supportsVision: true,
    supportsPdf: true,
  },
  // Groq Cloud (Ultra Fast)
  {
    id: "groq-qwen3.8-27b",
    name: "Qwen 3.8 27B",
    provider: "groq",
    providerLabel: "Groq Cloud",
    modelId: "qwen/qwen3.8-27b",
    tagline: "Groq hızında çok dilli sohbet, güçlü Türkçe ve anlık kod yanıtları.",
    category: "Ultra Hızlı",
    badge: "Anlık",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "groq-gpt-oss-120b",
    name: "GPT-OSS 120B",
    provider: "groq",
    providerLabel: "Groq Cloud",
    modelId: "openai/gpt-oss-120b",
    tagline: "Yüksek kapasiteli 120B açık model; Groq hızıyla strateji ve mantık.",
    category: "Ultra Hızlı",
    badge: "120B",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "groq-gpt-oss-20b",
    name: "GPT-OSS 20B",
    provider: "groq",
    providerLabel: "Groq Cloud",
    modelId: "openai/gpt-oss-20b",
    tagline: "En düşük gecikmeli hızlı taslak, özetleme ve soru-cevap motoru.",
    category: "Ultra Hızlı",
    badge: "Turbo",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  // OpenRouter (:free Coding & Reasoning)
  {
    id: "or-nemotron-ultra-550b",
    name: "Nemotron 3 Ultra 550B",
    provider: "openrouter",
    providerLabel: "OpenRouter Free",
    modelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    tagline: "Ücretsiz 550B dev mimari; zorlu yazılım tasarımı ve hata ayıklama için.",
    category: "Kodlama & Akıl Yürütme",
    badge: "550B Free",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "or-nemotron-3.5-lightning",
    name: "Nemotron 3.5 Lightning",
    provider: "openrouter",
    providerLabel: "OpenRouter Free",
    modelId: "nvidia/nemotron-3.5-lightning:free",
    tagline: "Hızlı ve ücretsiz kod üretimi, refactoring ve teknik açıklama.",
    category: "Kodlama & Akıl Yürütme",
    badge: "Free",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "or-flint-v1.1",
    name: "Flint v1.1",
    provider: "openrouter",
    providerLabel: "OpenRouter Free",
    modelId: "recursive/flint-v1.1:free",
    tagline: "Temiz, net ve doğrudan yanıtlar üreten hafif ücretsiz alternatif.",
    category: "Kodlama & Akıl Yürütme",
    badge: "Free",
    contextWindow: "128K",
    supportsVision: false,
    supportsPdf: false,
  },
];

export function getModelConfig(id?: string | null): AIModelConfig {
  if (!id) {
    return AI_MODELS[0];
  }
  return (
    AI_MODELS.find((m) => m.id === id || m.modelId === id) ?? AI_MODELS[0]
  );
}

export const PROVIDER_META: Record<
  AIModelConfig["provider"],
  {
    label: string;
    shortLabel: string;
    dotClass: string;
    badgeClass: string;
    description: string;
  }
> = {
  google: {
    label: "Google Gemini",
    shortLabel: "Gemini",
    dotClass: "bg-sky-400",
    badgeClass: "bg-sky-500/12 text-sky-300 border-sky-500/25",
    description: "Görsel/PDF analizi ve geniş bağlam",
  },
  groq: {
    label: "Groq Cloud",
    shortLabel: "Groq",
    dotClass: "bg-emerald-400",
    badgeClass: "bg-emerald-500/12 text-emerald-300 border-emerald-500/25",
    description: "Ultra düşük gecikmeli hızlı çıkarım",
  },
  openrouter: {
    label: "OpenRouter Free",
    shortLabel: "OpenRouter",
    dotClass: "bg-violet-400",
    badgeClass: "bg-violet-500/12 text-violet-300 border-violet-500/25",
    description: "Ücretsiz (:free) kodlama ve büyük modeller",
  },
};
