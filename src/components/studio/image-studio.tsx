"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowsOutSimple,
  Check,
  Code,
  Copy,
  DownloadSimple,
  Heart,
  ImageSquare,
  MagicWand,
  MagnifyingGlass,
  ShieldCheck,
  Shuffle,
  Sparkle,
  SpinnerGap,
  Trash,
  VideoCamera,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import {
  ASPECT_RATIOS,
  DEFAULT_IMAGE_MODEL_ID,
  IMAGE_MODELS,
  IMAGE_STYLES,
  SAMPLE_IMAGE_PROMPTS_TR,
  getImageModelConfig,
  type AspectRatioId,
  type GeneratedImageItem,
  type ImageModelId,
  type ImageStyleId,
} from "@/lib/ai/image-models";
import {
  deleteGalleryImage,
  listGalleryImages,
  saveGalleryImage,
  toggleGalleryFavorite,
} from "@/lib/storage/image-gallery";
import { cn } from "@/lib/utils";

function downloadDataUrlImage(item: GeneratedImageItem) {
  const ext = item.mimeType.includes("jpeg")
    ? "jpg"
    : item.mimeType.includes("webp")
      ? "webp"
      : "png";
  const slug = item.prompt
    .toLowerCase()
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

  const link = document.createElement("a");
  link.href = item.imageUrl;
  link.download = `${slug || "vektor-studio"}.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const QUICK_STARTERS: Array<{
  title: string;
  styleId: ImageStyleId;
  ratio: AspectRatioId;
  prompt: string;
}> = [
  {
    title: "Boğazda Fütüristik Kafe",
    styleId: "cinematic",
    ratio: "16:9",
    prompt: SAMPLE_IMAGE_PROMPTS_TR[0],
  },
  {
    title: "3D Neon Cam Küp",
    styleId: "3d-render",
    ratio: "1:1",
    prompt: SAMPLE_IMAGE_PROMPTS_TR[1],
  },
  {
    title: "Kapadokya Altın Saat",
    styleId: "photorealistic",
    ratio: "4:3",
    prompt: SAMPLE_IMAGE_PROMPTS_TR[4],
  },
];

export function ImageStudio() {
  const [prompt, setPrompt] = useState("");
  const [modelId, setModelId] = useState<ImageModelId>(DEFAULT_IMAGE_MODEL_ID);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>("1:1");
  const [styleId, setStyleId] = useState<ImageStyleId>("photorealistic");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [enhancePrompt, setEnhancePrompt] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [gallery, setGallery] = useState<GeneratedImageItem[]>([]);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [galleryFilter, setGalleryFilter] = useState<"all" | "favorites">("all");
  const [gallerySearch, setGallerySearch] = useState("");
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [sampleCursor, setSampleCursor] = useState(0);
  const [imageQuota, setImageQuota] = useState<{
    remaining: number;
    limit: number;
    unlimited?: boolean;
  } | null>(null);

  const selectedModel = getImageModelConfig(modelId);

  // Load persisted IndexedDB gallery & live image quota on mount
  useEffect(() => {
    let cancelled = false;
    listGalleryImages().then((items) => {
      if (cancelled) return;
      setGallery(items);
      if (items.length > 0) {
        setActiveImageId(items[0].id);
      }
    });
    fetch("/api/quota", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            unlimited?: boolean;
            image?: { remaining: number; limit: number };
          } | null
        ) => {
          if (cancelled || !data?.image) return;
          setImageQuota({
            remaining: data.image.remaining,
            limit: data.image.limit,
            unlimited: Boolean(data.unlimited),
          });
        }
      )
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, []);

  // Elapsed timer while generating
  useEffect(() => {
    if (!generating) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - started) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [generating]);

  // Escape closes lightbox
  useEffect(() => {
    if (!lightboxOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setLightboxOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [lightboxOpen]);

  const activeImage = useMemo(() => {
    if (!activeImageId) return gallery[0] ?? null;
    return gallery.find((g) => g.id === activeImageId) ?? gallery[0] ?? null;
  }, [gallery, activeImageId]);

  const filteredGallery = useMemo(() => {
    const q = gallerySearch.trim().toLowerCase();
    return gallery.filter((item) => {
      if (galleryFilter === "favorites" && !item.favorite) return false;
      if (!q) return true;
      return (
        item.prompt.toLowerCase().includes(q) ||
        item.enhancedPrompt.toLowerCase().includes(q) ||
        item.modelName.toLowerCase().includes(q)
      );
    });
  }, [gallery, galleryFilter, gallerySearch]);

  const runGeneration = useCallback(
    async (overrides?: {
      prompt?: string;
      styleId?: ImageStyleId;
      aspectRatio?: AspectRatioId;
    }) => {
      const targetPrompt = (overrides?.prompt ?? prompt).trim();
      const targetStyle = overrides?.styleId ?? styleId;
      const targetRatio = overrides?.aspectRatio ?? aspectRatio;

      if (!targetPrompt || generating) return;

      if (overrides?.prompt !== undefined) setPrompt(overrides.prompt);
      if (overrides?.styleId !== undefined) setStyleId(overrides.styleId);
      if (overrides?.aspectRatio !== undefined) {
        setAspectRatio(overrides.aspectRatio);
      }

      setError(null);
      setElapsedSec(0);
      setGenerating(true);

      try {
        const res = await fetch("/api/images/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: targetPrompt,
            modelId,
            aspectRatio: selectedModel.supportsAspectRatio ? targetRatio : "1:1",
            styleId: targetStyle,
            negativePrompt: selectedModel.supportsNegativePrompt
              ? negativePrompt.trim()
              : undefined,
            enhancePrompt,
          }),
        });

        const data = (await res.json()) as GeneratedImageItem & {
          error?: string;
          quota?: { remaining: number; limit: number };
        };

        if (!res.ok || data.error) {
          setError(data.error ?? "Görsel üretilirken bir hata oluştu.");
          return;
        }

        if (data.quota) {
          setImageQuota((prev) => ({
            remaining: data.quota!.remaining,
            limit: data.quota!.limit,
            unlimited: data.quota!.limit === 0 || prev?.unlimited,
          }));
        }

        await saveGalleryImage(data);
        setGallery((prev) => [data, ...prev]);
        setActiveImageId(data.id);
      } catch {
        setError("Sunucuya bağlanılamadı. Lütfen tekrar dene.");
      } finally {
        setGenerating(false);
      }
    },
    [
      prompt,
      styleId,
      aspectRatio,
      generating,
      modelId,
      selectedModel.supportsAspectRatio,
      selectedModel.supportsNegativePrompt,
      negativePrompt,
      enhancePrompt,
    ]
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    runGeneration();
  }

  function handleRandomIdea() {
    const nextIdx = sampleCursor % SAMPLE_IMAGE_PROMPTS_TR.length;
    setPrompt(SAMPLE_IMAGE_PROMPTS_TR[nextIdx]);
    setSampleCursor((prev) => prev + 1);
  }

  async function handleToggleFavorite(item: GeneratedImageItem) {
    const updated = await toggleGalleryFavorite(item);
    setGallery((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
  }

  async function handleDelete(id: string) {
    await deleteGalleryImage(id);
    setGallery((prev) => {
      const next = prev.filter((g) => g.id !== id);
      if (activeImageId === id) {
        setActiveImageId(next[0]?.id ?? null);
      }
      return next;
    });
  }

  async function handleCopyPrompt(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  }

  function handleReuseSettings(item: GeneratedImageItem) {
    setPrompt(item.prompt);
    setModelId(item.modelId);
    setAspectRatio(item.aspectRatio);
    setStyleId(item.styleId);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#090d16] text-slate-100">
      {/* Studio Top Bar */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#18233a] bg-[#0a0f1c]/95 px-4 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Sohbete Dön</span>
          </Link>

          <div className="hidden h-5 w-px bg-[#1f2c48] sm:block" />

          <div className="flex items-center gap-2">
            <VektorLogo size={26} />
            <span className="text-sm font-semibold tracking-tight text-slate-50">
              Vektor Vision
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/youtube"
            className="hidden items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1 text-xs font-medium text-rose-300 transition-colors hover:border-rose-500/45 hover:text-rose-200 sm:inline-flex"
          >
            <VideoCamera size={14} aria-hidden="true" />
            <span>Vektor Video</span>
          </Link>
          <Link
            href="/plus?from=codex"
            className="hidden items-center gap-1.5 rounded-xl border border-violet-500/35 bg-[#141933] px-2.5 py-1 text-xs font-medium text-violet-200 transition-colors hover:border-violet-400/60 hover:text-white sm:inline-flex"
          >
            <Code size={14} aria-hidden="true" />
            <span>Vektor Codex</span>
            <span className="rounded bg-violet-500/25 px-1 py-0.5 font-mono text-[9px] text-violet-200">
              PLUS
            </span>
          </Link>
          <Link
            href="/status"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1 font-mono text-[11px] text-emerald-300 transition-colors hover:border-emerald-500/45 hover:text-emerald-200"
          >
            <ShieldCheck size={13} aria-hidden="true" />
            <span>
              {imageQuota
                ? imageQuota.unlimited || imageQuota.limit === 0
                  ? "Sınırsız"
                  : `${imageQuota.remaining}/${imageQuota.limit} hak`
                : "Sınırsız"}
            </span>
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300 md:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Vektor Vision Motoru
          </span>
          <span className="rounded-lg border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1 font-mono text-[11px] text-slate-300">
            {gallery.length} görsel
          </span>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 p-4 sm:p-6 lg:flex-row">
        {/* Left Control Panel */}
        <section
          aria-label="Görsel üretim ayarları"
          className="w-full shrink-0 lg:w-[390px]"
        >
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5"
          >
            {/* Prompt Box */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="studio-prompt"
                  className="text-xs font-semibold text-slate-200"
                >
                  Görsel Tarifi (Türkçe veya İngilizce)
                </label>
                <button
                  type="button"
                  onClick={handleRandomIdea}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2 py-1 text-[11px] font-medium text-sky-300 transition-colors hover:border-sky-400/50 hover:text-sky-200"
                >
                  <Shuffle size={12} aria-hidden="true" />
                  <span>Rastgele Fikir</span>
                </button>
              </div>
              <textarea
                id="studio-prompt"
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    runGeneration();
                  }
                }}
                placeholder="Örn: İstanbul Boğazı'nda gün batımında fütüristik cam kafe, sinematik ışık ve su yansımaları..."
                className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            {/* Model Selection */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-200">
                Üretim Modeli
              </p>
              <div className="grid grid-cols-1 gap-2">
                {IMAGE_MODELS.map((m) => {
                  const selected = m.id === modelId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModelId(m.id)}
                      className={cn(
                        "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                        selected
                          ? "border-sky-400/60 bg-[#15223d]"
                          : "border-[#1d2b46] bg-[#0a101f] hover:border-[#2e436c] hover:bg-[#10192e]"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-100">
                          {m.name}
                        </span>
                        <span className="rounded border border-[#26385b] bg-[#0c1324] px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                          {m.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                        {m.tagline}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aspect Ratio */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-200">
                  En-Boy Oranı
                </p>
                {!selectedModel.supportsAspectRatio && (
                  <span className="text-[10px] text-amber-300">
                    Vektor Vision Pro sabit 1:1 üretir
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {ASPECT_RATIOS.map((ratio) => {
                  const disabled =
                    !selectedModel.supportsAspectRatio && ratio.id !== "1:1";
                  const active =
                    (selectedModel.supportsAspectRatio ? aspectRatio : "1:1") ===
                    ratio.id;
                  return (
                    <button
                      key={ratio.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setAspectRatio(ratio.id)}
                      className={cn(
                        "flex cursor-pointer flex-col items-center rounded-xl border py-2 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                        active
                          ? "border-emerald-500/60 bg-emerald-500/12 text-emerald-200"
                          : "border-[#1f2d4a] bg-[#0a101f] text-slate-300 hover:border-[#324873]"
                      )}
                    >
                      <span className="font-mono text-xs font-semibold">
                        {ratio.label}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {ratio.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Style Presets */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-200">
                Stil Ön Ayarı
              </p>
              <div className="flex flex-wrap gap-1.5">
                {IMAGE_STYLES.map((st) => {
                  const active = st.id === styleId;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStyleId(st.id)}
                      className={cn(
                        "cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                        active
                          ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                          : "border-[#1f2d4a] bg-[#0a101f] text-slate-400 hover:border-[#324873] hover:text-slate-200"
                      )}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Turkish Prompt Enhancer Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1f2d4a] bg-[#0a101f] px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                  <MagicWand
                    size={14}
                    className="text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>AI Prompt Zenginleştir</span>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Türkçe tarifini en yüksek kalite için İngilizce sahne tarifine
                  dönüştürür.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enhancePrompt}
                aria-label="AI Prompt Zenginleştir"
                onClick={() => setEnhancePrompt((prev) => !prev)}
                className={cn(
                  "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                  enhancePrompt
                    ? "border-emerald-400 bg-emerald-500"
                    : "border-[#2a3c61] bg-[#162138]"
                )}
              >
                <span
                  className={cn(
                    "inline-block h-4 w-4 rounded-full bg-white transition-transform",
                    enhancePrompt ? "translate-x-5" : "translate-x-1"
                  )}
                />
              </button>
            </div>

            {/* Optional Negative Prompt (Phoenix 1.0) */}
            {selectedModel.supportsNegativePrompt && (
              <div>
                <label
                  htmlFor="studio-negative-prompt"
                  className="mb-1.5 block text-xs font-semibold text-slate-200"
                >
                  Negatif Prompt (İstenmeyen Öğeler)
                </label>
                <input
                  id="studio-negative-prompt"
                  type="text"
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="Örn: bulanık, filigran, düşük çözünürlük, bozuk metin"
                  className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200"
              >
                <WarningCircle
                  size={16}
                  className="mt-0.5 shrink-0 text-red-400"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={!prompt.trim() || generating}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-[#1a2640] disabled:text-slate-500"
            >
              {generating ? (
                <>
                  <SpinnerGap
                    size={18}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                  <span>Üretiliyor... {elapsedSec.toFixed(1)}s</span>
                </>
              ) : (
                <>
                  <Sparkle size={17} weight="fill" aria-hidden="true" />
                  <span>Görsel Üret</span>
                </>
              )}
            </button>
          </form>
        </section>

        {/* Right Preview Stage & Gallery */}
        <section className="flex min-w-0 flex-1 flex-col gap-6">
          {/* Active Showcase Stage */}
          <div className="overflow-hidden rounded-2xl border border-[#1d2a45] bg-[#0d1424]">
            {generating ? (
              <div className="flex min-h-[380px] flex-col items-center justify-center p-8 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
                  <SpinnerGap
                    size={28}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                </div>
                <p className="text-base font-semibold text-slate-100">
                  {selectedModel.name} görselini işliyor...
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-400">
                  Vektor Vision motoru üzerinde yüksek kaliteli çıktı
                  oluşturuluyor ({elapsedSec.toFixed(1)} sn).
                </p>
              </div>
            ) : activeImage ? (
              <div>
                <div className="relative flex min-h-[340px] items-center justify-center bg-[#070b13] p-4 sm:p-6">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeImage.imageUrl}
                    alt={activeImage.prompt}
                    onClick={() => setLightboxOpen(true)}
                    className="max-h-[520px] w-auto cursor-pointer rounded-xl border border-[#22314f] object-contain shadow-2xl shadow-black/70"
                  />
                </div>

                {/* Action & Metadata Bar */}
                <div className="space-y-3 border-t border-[#1b2740] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-sky-500/30 bg-sky-500/12 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-300">
                        {getImageModelConfig(activeImage.modelId).name}
                      </span>
                      <span className="rounded-md border border-[#243557] bg-[#11192c] px-2 py-0.5 font-mono text-[11px] text-slate-300">
                        {activeImage.aspectRatio}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {(activeImage.durationMs / 1000).toFixed(1)}s
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => downloadDataUrlImage(activeImage)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                      >
                        <DownloadSimple size={14} weight="bold" aria-hidden="true" />
                        <span>İndir</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLightboxOpen(true)}
                        aria-label="Tam ekran büyüt"
                        title="Tam ekran"
                        className="cursor-pointer rounded-lg border border-[#22314f] bg-[#121c33] p-1.5 text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
                      >
                        <ArrowsOutSimple size={15} aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(activeImage)}
                        aria-label={
                          activeImage.favorite
                            ? "Favorilerden çıkar"
                            : "Favorilere ekle"
                        }
                        title="Favori"
                        className={cn(
                          "cursor-pointer rounded-lg border p-1.5 transition-colors",
                          activeImage.favorite
                            ? "border-rose-500/45 bg-rose-500/15 text-rose-400"
                            : "border-[#22314f] bg-[#121c33] text-slate-300 hover:border-rose-400/40 hover:text-rose-300"
                        )}
                      >
                        <Heart
                          size={15}
                          weight={activeImage.favorite ? "fill" : "regular"}
                          aria-hidden="true"
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyPrompt(activeImage.prompt)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:border-[#354c78] hover:text-white"
                      >
                        {copiedPrompt ? (
                          <>
                            <Check
                              size={13}
                              className="text-emerald-400"
                              aria-hidden="true"
                            />
                            <span className="text-emerald-300">Kopyalandı</span>
                          </>
                        ) : (
                          <>
                            <Copy size={13} aria-hidden="true" />
                            <span>Kopyala</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleReuseSettings(activeImage)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:border-[#354c78] hover:text-white"
                      >
                        <ArrowCounterClockwise size={13} aria-hidden="true" />
                        <span>Yeniden Kullan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(activeImage.id)}
                        aria-label="Görseli sil"
                        title="Sil"
                        className="cursor-pointer rounded-lg border border-[#22314f] bg-[#121c33] p-1.5 text-slate-400 transition-colors hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
                      >
                        <Trash size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-100">
                    {activeImage.prompt}
                  </p>

                  {activeImage.enhancedPrompt &&
                    activeImage.enhancedPrompt !== activeImage.prompt && (
                      <div className="rounded-xl border border-[#1d2a45] bg-[#0a101f] px-3 py-2 text-xs text-slate-400">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                          Zenginleştirilmiş Prompt:{" "}
                        </span>
                        <span>{activeImage.enhancedPrompt}</span>
                      </div>
                    )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[380px] flex-col items-center justify-center p-6 text-center sm:p-10">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#243557] bg-[#10192d] text-sky-400">
                  <ImageSquare size={28} aria-hidden="true" />
                </div>
                <h1 className="text-xl font-semibold text-slate-100">
                  Vektor Vision Stüdyosu
                </h1>
                <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-400">
                  Vektor Vision Flash, Vision Pro, Vision Studio ve Vision Art
                  modelleriyle saniyeler içinde yüksek çözünürlüklü görseller
                  üret. Tüm görsellerin tarayıcı galerisinde güvenle saklanır.
                </p>

                <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {QUICK_STARTERS.map((starter) => (
                    <button
                      key={starter.title}
                      type="button"
                      onClick={() =>
                        runGeneration({
                          prompt: starter.prompt,
                          styleId: starter.styleId,
                          aspectRatio: starter.ratio,
                        })
                      }
                      className="cursor-pointer rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-3 text-left transition-colors hover:border-emerald-500/45 hover:bg-[#111b31]"
                    >
                      <p className="text-xs font-semibold text-slate-100">
                        {starter.title}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                        {starter.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Local IndexedDB Gallery */}
          <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-100">
                  Üretilen Görseller Galerisi
                </h2>
                <div className="flex rounded-lg border border-[#1f2d4a] bg-[#090d16] p-0.5">
                  <button
                    type="button"
                    onClick={() => setGalleryFilter("all")}
                    className={cn(
                      "cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                      galleryFilter === "all"
                        ? "bg-[#17233d] text-white"
                        : "text-slate-400 hover:text-slate-200"
                    )}
                  >
                    Tümü ({gallery.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setGalleryFilter("favorites")}
                    className={cn(
                      "cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                      galleryFilter === "favorites"
                        ? "bg-[#17233d] text-rose-300"
                        : "text-slate-400 hover:text-slate-200"
                    )}
                  >
                    Favoriler ({gallery.filter((g) => g.favorite).length})
                  </button>
                </div>
              </div>

              <div className="relative w-full sm:w-60">
                <MagnifyingGlass
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
                />
                <input
                  type="search"
                  value={gallerySearch}
                  onChange={(e) => setGallerySearch(e.target.value)}
                  placeholder="Galeride ara..."
                  aria-label="Galeride ara"
                  className="w-full rounded-xl border border-[#1f2d4a] bg-[#090d16] py-1.5 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>

            {filteredGallery.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#1f2d4a] py-10 text-center text-xs text-slate-500">
                {gallery.length === 0
                  ? "Henüz görsel üretilmedi. Soldaki panelden ilk görselini oluşturabilirsin."
                  : "Seçili filtreyle eşleşen görsel bulunamadı."}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {filteredGallery.map((item) => {
                  const isSelected = activeImage?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "group relative overflow-hidden rounded-xl border bg-[#090d16] transition-colors",
                        isSelected
                          ? "border-emerald-400/75"
                          : "border-[#1f2d4a] hover:border-[#354c78]"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveImageId(item.id)}
                        className="block w-full cursor-pointer text-left"
                      >
                        <div className="aspect-square overflow-hidden bg-[#070b13]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.imageUrl}
                            alt={item.prompt}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="p-2">
                          <p className="truncate text-[11px] font-medium text-slate-200">
                            {item.prompt}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                            {getImageModelConfig(item.modelId).name}
                          </p>
                        </div>
                      </button>

                      {item.favorite && (
                        <span
                          aria-label="Favori görsel"
                          className="pointer-events-none absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-rose-400"
                        >
                          <Heart size={13} weight="fill" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Lightbox */}
      {lightboxOpen && activeImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Görsel tam ekran önizleme"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative max-h-[92vh] max-w-[94vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Tam ekranı kapat"
              className="absolute -top-10 right-0 cursor-pointer rounded-lg bg-[#162138] p-1.5 text-slate-200 hover:bg-[#223254]"
            >
              <X size={18} aria-hidden="true" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeImage.imageUrl}
              alt={activeImage.prompt}
              className="max-h-[84vh] max-w-[92vw] rounded-2xl border border-[#2a3f66] object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
