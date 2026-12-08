import type { AIModelConfig } from "@/types/chat";

export const DEFAULT_MODEL_ID = "gemini-3.1-flash-lite";
export const VISION_FALLBACK_MODEL_ID = "gemini-3.1-flash-lite";

export const AI_MODELS: AIModelConfig[] = [
  // Vektor Core (Multimodal: Vision + PDF)
  {
    id: "gemini-3.1-flash-lite",
    name: "Vektor Flash",
    provider: "google",
    providerLabel: "Vektor Core",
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
    name: "Vektor Pro",
    provider: "google",
    providerLabel: "Vektor Core",
    modelId: "gemini-3-flash-preview",
    tagline:
      "Karmaşık problemler, çok modlu görsel/belge analizi ve derin akıl yürütme.",
    category: "Genel",
    badge: "Derin Zekâ",
    contextWindow: "1M",
    supportsVision: true,
    supportsPdf: true,
  },
  // Vektor Turbo (Ultra Fast)
  {
    id: "groq-qwen3.8-27b",
    name: "Vektor Pulse",
    provider: "groq",
    providerLabel: "Vektor Turbo",
    modelId: "qwen/qwen3.8-27b",
    tagline:
      "Milisaniyeler içinde çok dilli sohbet, akıcı Türkçe ve anlık teknik yanıtlar.",
    category: "Ultra Hızlı",
    badge: "Ultra Hızlı",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "groq-gpt-oss-120b",
    name: "Vektor Prime",
    provider: "groq",
    providerLabel: "Vektor Turbo",
    modelId: "openai/gpt-oss-120b",
    tagline:
      "Yüksek kapasiteli strateji, kapsamlı analiz ve hızlı mantıksal çıkarım.",
    category: "Ultra Hızlı",
    badge: "Strateji",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "groq-gpt-oss-20b",
    name: "Vektor Air",
    provider: "groq",
    providerLabel: "Vektor Turbo",
    modelId: "openai/gpt-oss-20b",
    tagline:
      "En düşük gecikmeli hızlı taslak, özetleme ve anlık soru-cevap motoru.",
    category: "Ultra Hızlı",
    badge: "Anlık",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  // Vektor Apex (Coding & Flagship Reasoning)
  {
    id: "vektor-ergo-1.0",
    name: "Vektor Omega",
    provider: "openrouter",
    providerLabel: "Vektor Apex",
    modelId: "amazon/ergo-1.0",
    bedrockModelId: "global.amazon.ergo-1.0",
    defaultMaxOutputTokens: 16384,
    tagline:
      "1M bağlamlı amiral gemisi; sürekli derin akıl yürütme, çok adımlı ajan iş akışları ve yazılım mühendisliği.",
    category: "Kodlama & Akıl Yürütme",
    badge: "Amiral Gemisi",
    contextWindow: "1M",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "or-nemotron-ultra-550b",
    name: "Vektor Codex",
    provider: "openrouter",
    providerLabel: "Vektor Apex",
    modelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    tagline:
      "Amiral gemisi yazılım mimarisi, tam yığın kodlama ve karmaşık hata ayıklama.",
    category: "Kodlama & Akıl Yürütme",
    badge: "Kodlama",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "or-nemotron-3.5-lightning",
    name: "Vektor Ultra",
    provider: "openrouter",
    providerLabel: "Vektor Apex",
    modelId: "nvidia/nemotron-3.5-lightning:free",
    tagline:
      "Hızlı sistem tasarımı, refactoring, teknik dokümantasyon ve çok adımlı analiz.",
    category: "Kodlama & Akıl Yürütme",
    badge: "Akıl Yürütme",
    contextWindow: "131K",
    supportsVision: false,
    supportsPdf: false,
  },
  {
    id: "or-flint-v1.1",
    name: "Vektor Spark",
    provider: "openrouter",
    providerLabel: "Vektor Apex",
    modelId: "recursive/flint-v1.1:free",
    tagline:
      "Temiz, net ve doğrudan yanıtlar üreten hafif ve akıcı dil modeli.",
    category: "Kodlama & Akıl Yürütme",
    badge: "Akıcı",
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
    label: "Vektor Core",
    shortLabel: "Core",
    dotClass: "bg-sky-400",
    badgeClass: "bg-sky-500/12 text-sky-300 border-sky-500/25",
    description: "Çok modlu görsel/PDF analizi ve geniş bağlam",
  },
  groq: {
    label: "Vektor Turbo",
    shortLabel: "Turbo",
    dotClass: "bg-emerald-400",
    badgeClass: "bg-emerald-500/12 text-emerald-300 border-emerald-500/25",
    description: "Ultra düşük gecikmeli yüksek hızlı çıkarım",
  },
  openrouter: {
    label: "Vektor Apex",
    shortLabel: "Apex",
    dotClass: "bg-violet-400",
    badgeClass: "bg-violet-500/12 text-violet-300 border-violet-500/25",
    description: "İleri seviye kodlama ve derin akıl yürütme",
  },
};
