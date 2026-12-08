export type ImageModelId =
  | "flux-2-klein-4b"
  | "flux-1-schnell"
  | "leonardo-phoenix-1.0"
  | "leonardo-lucid-origin";

export type AspectRatioId = "1:1" | "16:9" | "9:16" | "4:3";

export type ImageStyleId =
  | "none"
  | "photorealistic"
  | "cinematic"
  | "digital-art"
  | "3d-render"
  | "minimalist"
  | "cyberpunk";

export interface ImageModelConfig {
  id: ImageModelId;
  cfModel: string;
  name: string;
  providerLabel: string;
  badge: string;
  tagline: string;
  requestFormat: "json" | "multipart";
  supportsAspectRatio: boolean;
  supportsNegativePrompt: boolean;
  defaultSteps: number;
}

export const DEFAULT_IMAGE_MODEL_ID: ImageModelId = "flux-2-klein-4b";

export const IMAGE_MODELS: ImageModelConfig[] = [
  {
    id: "flux-2-klein-4b",
    cfModel: "@cf/black-forest-labs/flux-2-klein-4b",
    name: "Vektor Vision Flash",
    providerLabel: "Vektor Vision",
    badge: "Varsayılan · Hızlı",
    tagline:
      "Yeni nesil hızlı görsel motoru; çoklu en-boy oranı desteği ve keskin görsel detay.",
    requestFormat: "multipart",
    supportsAspectRatio: true,
    supportsNegativePrompt: false,
    defaultSteps: 4,
  },
  {
    id: "flux-1-schnell",
    cfModel: "@cf/black-forest-labs/flux-1-schnell",
    name: "Vektor Vision Pro",
    providerLabel: "Vektor Vision",
    badge: "Yüksek Detay",
    tagline:
      "Yüksek çözünürlüklü, fotogerçekçi kare (1:1) kompozisyonlar ve doğal ışık dengesi.",
    requestFormat: "json",
    supportsAspectRatio: false,
    supportsNegativePrompt: false,
    defaultSteps: 4,
  },
  {
    id: "leonardo-phoenix-1.0",
    cfModel: "@cf/leonardo/phoenix-1.0",
    name: "Vektor Vision Studio",
    providerLabel: "Vektor Vision",
    badge: "Prompt Sadakati",
    tagline:
      "Karmaşık sahne tariflerine yüksek sadakat ve negatif prompt hassasiyeti.",
    requestFormat: "json",
    supportsAspectRatio: true,
    supportsNegativePrompt: true,
    defaultSteps: 18,
  },
  {
    id: "leonardo-lucid-origin",
    cfModel: "@cf/leonardo/lucid-origin",
    name: "Vektor Vision Art",
    providerLabel: "Vektor Vision",
    badge: "Sanatsal",
    tagline:
      "İllüstrasyon, konsept tasarım ve canlı renk paletleri için en esnek görsel motor.",
    requestFormat: "json",
    supportsAspectRatio: true,
    supportsNegativePrompt: false,
    defaultSteps: 18,
  },
];

export function getImageModelConfig(id?: string | null): ImageModelConfig {
  return (
    IMAGE_MODELS.find((m) => m.id === id) ?? IMAGE_MODELS[0]
  );
}

export interface AspectRatioOption {
  id: AspectRatioId;
  label: string;
  hint: string;
  width: number;
  height: number;
}

export const ASPECT_RATIOS: AspectRatioOption[] = [
  { id: "1:1", label: "1:1", hint: "Kare", width: 1024, height: 1024 },
  { id: "16:9", label: "16:9", hint: "Yatay", width: 1024, height: 576 },
  { id: "9:16", label: "9:16", hint: "Dikey", width: 576, height: 1024 },
  { id: "4:3", label: "4:3", hint: "Klasik", width: 1024, height: 768 },
];

export function getAspectRatioOption(id?: string | null): AspectRatioOption {
  return ASPECT_RATIOS.find((a) => a.id === id) ?? ASPECT_RATIOS[0];
}

export interface ImageStyleOption {
  id: ImageStyleId;
  label: string;
  promptSuffix: string;
}

export const IMAGE_STYLES: ImageStyleOption[] = [
  { id: "none", label: "Serbest", promptSuffix: "" },
  {
    id: "photorealistic",
    label: "Fotogerçekçi",
    promptSuffix:
      "photorealistic editorial photography, natural lighting, crisp 85mm lens focus, rich texture, ultra detailed",
  },
  {
    id: "cinematic",
    label: "Sinematik",
    promptSuffix:
      "cinematic movie still, dramatic rim lighting, anamorphic depth of field, atmospheric color grading, high contrast",
  },
  {
    id: "3d-render",
    label: "3D Render",
    promptSuffix:
      "clean 3D Octane render, soft studio illumination, glass and matte metallic materials, isometric precision, sharp reflections",
  },
  {
    id: "digital-art",
    label: "Dijital İllüstrasyon",
    promptSuffix:
      "modern digital concept illustration, crisp linework, vibrant harmonious palette, gallery-grade composition",
  },
  {
    id: "minimalist",
    label: "Minimalist",
    promptSuffix:
      "clean minimalist geometric composition, generous negative space, subtle dark slate and emerald accents, modern design",
  },
  {
    id: "cyberpunk",
    label: "Siberpunk Neon",
    promptSuffix:
      "futuristic cyberpunk night atmosphere, volumetric rain reflections, electric cyan and emerald neon lights, sleek sci-fi architecture",
  },
];

export function getImageStyleOption(id?: string | null): ImageStyleOption {
  return IMAGE_STYLES.find((s) => s.id === id) ?? IMAGE_STYLES[0];
}

export const SAMPLE_IMAGE_PROMPTS_TR: string[] = [
  "İstanbul Boğazı'nda gün batımında cam cepheli fütüristik bir mimari kafe, sıcak iç aydınlatma ve su yansımaları",
  "Karanlık stüdyoda zümrüt yeşili ve buz mavisi neon ışıklarla aydınlatılmış minimalist geometrik cam küp, 3D ürün çekimi",
  "Sisli Karadeniz yaylasında ahşap modern bir dağ evi, sabah ışığı, çam ağaçları ve berrak gökyüzü",
  "Yüksek teknoloji bir yazılım geliştiricinin gece çalışma masası, ultra geniş monitörde parlayan kodlar, yağmurlu pencere manzarası",
  "Altın saatlerde Kapadokya vadisi üzerinde süzülen sıcak hava balonları, sinematik geniş açı fotoğraf",
  "Minimalist koyu arka plan üzerinde parlayan vektörel veri akışı ve kristal prizma, teknoloji markası kapak görseli",
];

export interface GeneratedImageItem {
  id: string;
  imageUrl: string;
  mimeType: string;
  prompt: string;
  enhancedPrompt: string;
  modelId: ImageModelId;
  modelName: string;
  aspectRatio: AspectRatioId;
  styleId: ImageStyleId;
  durationMs: number;
  favorite: boolean;
  createdAt: string;
}
