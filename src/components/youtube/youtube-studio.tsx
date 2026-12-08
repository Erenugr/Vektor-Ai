"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Copy,
  DownloadSimple,
  FilmSlate,
  ImageSquare,
  MagicWand,
  ShieldCheck,
  SlidersHorizontal,
  Sparkle,
  SpinnerGap,
  UploadSimple,
  VideoCamera,
  WarningCircle,
  Wrench,
} from "@phosphor-icons/react";
import type {
  VideoPackResponse,
  VideoScene,
} from "@/app/api/youtube/video-pack/route";
import { VektorLogo } from "@/components/brand/vektor-logo";
import { VideoPreviewPlayer } from "@/components/youtube/video-preview-player";
import { YouTubeAnalyzersPanel } from "@/components/youtube/youtube-analyzers-panel";
import { YouTubeSkillsPanel } from "@/components/youtube/youtube-skills-panel";
import {
  IMAGE_STYLES,
  type AspectRatioId,
  type ImageStyleId,
} from "@/lib/ai/image-models";
import {
  DEFAULT_VOICE_PROFILE,
  loadVoiceProfile,
  saveVoiceProfile,
} from "@/lib/youtube/skills";
import { cn } from "@/lib/utils";

type StudioTab = "creator" | "skills" | "tools";

const VIDEO_IDEA_STARTERS = [
  {
    title: "Mariana Çukuru'nun 5 Gizemi",
    format: "shorts" as const,
    styleId: "cinematic" as ImageStyleId,
    topic:
      "Mariana Çukuru'nun 11 km derinliğinde yaşayan en gizemli 5 canlı ve ezici okyanus basıncı",
  },
  {
    title: "2026 Yazılım Yol Haritası",
    format: "landscape" as const,
    styleId: "3d-render" as ImageStyleId,
    topic:
      "2026 yılında sıfırdan yazılım öğrenip 6 ayda ilk SaaS ürününü geliştirme rehberi",
  },
  {
    title: "Odaklanmayı 3 Kat Artıran Kural",
    format: "shorts" as const,
    styleId: "photorealistic" as ImageStyleId,
    topic:
      "Telefon bağımlılığını kırıp günde 90 dakikada 6 saatlik iş bitiren derin odaklanma tekniği",
  },
  {
    title: "Yapay Zekâ ile Tek Kişilik Ajans",
    format: "landscape" as const,
    styleId: "cyberpunk" as ImageStyleId,
    topic:
      "Tek başına ücretsiz yapay zekâ araçlarıyla içerik ve tasarım ajansı kurmanın 4 adımı",
  },
];

export function YouTubeStudio() {
  const [activeTab, setActiveTab] = useState<StudioTab>("creator");
  const [voiceProfile, setVoiceProfile] = useState(DEFAULT_VOICE_PROFILE);

  // Creator form state
  const [topic, setTopic] = useState("");
  const [format, setFormat] = useState<"shorts" | "landscape">("shorts");
  const [language, setLanguage] = useState<"tr" | "en">("tr");
  const [styleId, setStyleId] = useState<ImageStyleId>("cinematic");
  const [sceneCount, setSceneCount] = useState<number>(4);
  const [channelWatermark, setChannelWatermark] = useState("VEKTOR AI");

  const [generatingPack, setGeneratingPack] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);
  const [pack, setPack] = useState<VideoPackResponse | null>(null);

  // Visual batch & single scene generation state
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [loadingSceneId, setLoadingSceneId] = useState<string | null>(null);
  const [loadingThumb, setLoadingThumb] = useState(false);
  const [copiedSeo, setCopiedSeo] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setVoiceProfile(loadVoiceProfile());
    });
    return () => {
      active = false;
    };
  }, []);

  function handleSaveVoice(next: string) {
    setVoiceProfile(next);
    saveVoiceProfile(next);
  }

  async function generateVideoPack(overrides?: {
    topic?: string;
    format?: "shorts" | "landscape";
    styleId?: ImageStyleId;
  }) {
    const targetTopic = (overrides?.topic ?? topic).trim();
    const targetFormat = overrides?.format ?? format;
    const targetStyle = overrides?.styleId ?? styleId;
    if (!targetTopic || generatingPack) return;

    if (overrides?.topic !== undefined) setTopic(overrides.topic);
    if (overrides?.format !== undefined) setFormat(overrides.format);
    if (overrides?.styleId !== undefined) setStyleId(overrides.styleId);

    setPackError(null);
    setGeneratingPack(true);

    try {
      const res = await fetch("/api/youtube/video-pack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: targetTopic,
          format: targetFormat,
          language,
          styleId: targetStyle,
          sceneCount,
          voiceProfile,
        }),
      });

      const data = (await res.json()) as VideoPackResponse & { error?: string };
      if (!res.ok || data.error) {
        setPackError(data.error ?? "Video paketi oluşturulamadı.");
        return;
      }

      setPack(data);
    } catch {
      setPackError("Sunucuya bağlanılamadı. Lütfen tekrar dene.");
    } finally {
      setGeneratingPack(false);
    }
  }

  async function callImageApi(
    visualPrompt: string,
    ratio: AspectRatioId
  ): Promise<string | null> {
    const res = await fetch("/api/images/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: visualPrompt,
        modelId: "flux-2-klein-4b",
        aspectRatio: ratio,
        styleId: "none",
        enhancePrompt: false,
      }),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error ?? `Görsel üretilemedi (HTTP ${res.status})`);
    }
    const data = (await res.json()) as { imageUrl?: string };
    return data.imageUrl ?? null;
  }

  async function handleGenerateSceneImage(scene: VideoScene) {
    if (!pack || loadingSceneId || batchProgress) return;
    setPackError(null);
    setLoadingSceneId(scene.id);
    try {
      const ratio: AspectRatioId = pack.format === "shorts" ? "9:16" : "16:9";
      const url = await callImageApi(scene.visualPrompt, ratio);
      if (url) {
        setPack((prev) =>
          prev
            ? {
                ...prev,
                scenes: prev.scenes.map((s) =>
                  s.id === scene.id ? { ...s, imageUrl: url } : s
                ),
              }
            : prev
        );
      }
    } catch (err) {
      setPackError(
        err instanceof Error ? err.message : "Sahne görseli üretilemedi."
      );
    } finally {
      setLoadingSceneId(null);
    }
  }

  async function handleGenerateThumbnail() {
    if (!pack || loadingThumb || batchProgress) return;
    setPackError(null);
    setLoadingThumb(true);
    try {
      const url = await callImageApi(pack.thumbnailPrompt, "16:9");
      if (url) {
        setPack((prev) => (prev ? { ...prev, thumbnailUrl: url } : prev));
      }
    } catch (err) {
      setPackError(
        err instanceof Error ? err.message : "Kapak görseli üretilemedi."
      );
    } finally {
      setLoadingThumb(false);
    }
  }

  async function handleGenerateAllVisuals() {
    if (!pack || batchProgress) return;
    setPackError(null);
    const ratio: AspectRatioId = pack.format === "shorts" ? "9:16" : "16:9";
    const total = pack.scenes.length + 1;
    let done = 0;
    setBatchProgress({ done: 0, total });

    try {
      for (const scene of pack.scenes) {
        if (!scene.imageUrl) {
          const url = await callImageApi(scene.visualPrompt, ratio);
          if (url) {
            setPack((prev) =>
              prev
                ? {
                    ...prev,
                    scenes: prev.scenes.map((s) =>
                      s.id === scene.id ? { ...s, imageUrl: url } : s
                    ),
                  }
                : prev
            );
          }
        }
        done += 1;
        setBatchProgress({ done, total });
      }

      if (!pack.thumbnailUrl) {
        const thumbUrl = await callImageApi(pack.thumbnailPrompt, "16:9");
        if (thumbUrl) {
          setPack((prev) =>
            prev ? { ...prev, thumbnailUrl: thumbUrl } : prev
          );
        }
      }
      setBatchProgress({ done: total, total });
    } catch (err) {
      setPackError(
        err instanceof Error
          ? err.message
          : "Bazı görseller üretilirken kota veya bağlantı sınırı oluştu."
      );
    } finally {
      setBatchProgress(null);
    }
  }

  function handleUploadSceneImage(
    sceneId: string,
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const dataUrl = reader.result;
        setPack((prev) =>
          prev
            ? {
                ...prev,
                scenes: prev.scenes.map((s) =>
                  s.id === sceneId ? { ...s, imageUrl: dataUrl } : s
                ),
              }
            : prev
        );
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function updateSceneField<K extends keyof VideoScene>(
    sceneId: string,
    field: K,
    value: VideoScene[K]
  ) {
    setPack((prev) =>
      prev
        ? {
            ...prev,
            scenes: prev.scenes.map((s) =>
              s.id === sceneId ? { ...s, [field]: value } : s
            ),
          }
        : prev
    );
  }

  function handleDownloadThumbnail() {
    if (!pack?.thumbnailUrl) return;
    const a = document.createElement("a");
    a.href = pack.thumbnailUrl;
    a.download = "vektor-youtube-kapak.jpg";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function handleCopySeo() {
    if (!pack) return;
    const block = [
      pack.title,
      "",
      pack.seo.description,
      "",
      ...pack.chapters.map((c) => `${c.label} ${c.title}`),
      "",
      `Etiketler: ${pack.seo.tags.join(", ")}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(block);
      setCopiedSeo(true);
      window.setTimeout(() => setCopiedSeo(false), 1600);
    } catch {
      // Ignore clipboard error
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void generateVideoPack();
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#090d16] text-slate-100">
      {/* Header */}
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
              YouTube Video Stüdyosu
            </span>
            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-rose-300">
              AGENT
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/studio"
            className="hidden items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-emerald-500/45 hover:text-emerald-200 sm:inline-flex"
          >
            <ImageSquare size={14} aria-hidden="true" />
            <span>Görsel Stüdyosu</span>
          </Link>
          <Link
            href="/status"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:border-emerald-500/45"
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Kota</span>
          </Link>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 sm:p-6">
        {/* Top Navigation Tabs */}
        <div
          role="tablist"
          aria-label="YouTube Stüdyosu bölümleri"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-2"
        >
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                {
                  id: "creator",
                  label: "Tek Tıkla Video Üret",
                  icon: VideoCamera,
                  badge: "Shorts & 16:9",
                },
                {
                  id: "skills",
                  label: "11 YouTube Agent Skill",
                  icon: MagicWand,
                  badge: "voice.md",
                },
                {
                  id: "tools",
                  label: "Skorlayıcı & SRT / CSV",
                  icon: Wrench,
                  badge: "Anlık",
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors",
                    active
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-300 hover:bg-[#152139] hover:text-white"
                  )}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-mono text-[10px]",
                      active
                        ? "bg-slate-950/20 text-slate-950"
                        : "bg-[#152036] text-slate-400"
                    )}
                  >
                    {tab.badge}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="hidden pr-2 font-mono text-[11px] text-slate-400 lg:inline">
            youtube-agent-skill · 21 Kanca · FLUX · WebM
          </span>
        </div>

        {/* TAB 1: FULL VIDEO CREATOR */}
        {activeTab === "creator" && (
          <div className="flex flex-col gap-6 lg:flex-row">
            {/* Left Creation Form */}
            <section className="w-full shrink-0 lg:w-[390px]">
              <form
                onSubmit={handleFormSubmit}
                className="space-y-4 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5"
              >
                <div>
                  <label
                    htmlFor="yt-video-topic"
                    className="mb-1.5 block text-xs font-semibold text-slate-200"
                  >
                    Ne Videosu Üretmek İstiyorsun?
                  </label>
                  <textarea
                    id="yt-video-topic"
                    rows={4}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Örn: Mariana Çukuru'nda yaşayan en ilginç 5 deniz canlısı hakkında sürükleyici bir Shorts videosu..."
                    className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                {/* Format & Language */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-slate-200">
                      Video Formatı
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFormat("shorts")}
                        className={cn(
                          "cursor-pointer rounded-xl border py-2 text-xs font-medium transition-colors",
                          format === "shorts"
                            ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                            : "border-[#1f2d4a] bg-[#0a101f] text-slate-400 hover:text-slate-200"
                        )}
                      >
                        9:16 Shorts
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormat("landscape")}
                        className={cn(
                          "cursor-pointer rounded-xl border py-2 text-xs font-medium transition-colors",
                          format === "landscape"
                            ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                            : "border-[#1f2d4a] bg-[#0a101f] text-slate-400 hover:text-slate-200"
                        )}
                      >
                        16:9 Yatay
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-slate-200">
                      Dil &amp; Sahne
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        aria-label="Video dili"
                        value={language}
                        onChange={(e) =>
                          setLanguage(e.target.value as "tr" | "en")
                        }
                        className="rounded-xl border border-[#243454] bg-[#090d16] px-2.5 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                      >
                        <option value="tr">Türkçe</option>
                        <option value="en">English</option>
                      </select>
                      <select
                        aria-label="Sahne sayısı"
                        value={sceneCount}
                        onChange={(e) => setSceneCount(Number(e.target.value))}
                        className="rounded-xl border border-[#243454] bg-[#090d16] px-2.5 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                      >
                        <option value={4}>4 Sahne</option>
                        <option value={5}>5 Sahne</option>
                        <option value={6}>6 Sahne</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Visual Style */}
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-200">
                    Görsel Stili
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {IMAGE_STYLES.filter((s) => s.id !== "none").map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setStyleId(st.id)}
                        className={cn(
                          "cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                          styleId === st.id
                            ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                            : "border-[#1f2d4a] bg-[#0a101f] text-slate-400 hover:text-slate-200"
                        )}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Channel Watermark */}
                <div>
                  <label
                    htmlFor="yt-watermark"
                    className="mb-1.5 block text-xs font-semibold text-slate-200"
                  >
                    Kanal Filigranı (Videoda Sağ Üstte)
                  </label>
                  <input
                    id="yt-watermark"
                    type="text"
                    maxLength={28}
                    value={channelWatermark}
                    onChange={(e) => setChannelWatermark(e.target.value)}
                    placeholder="Kanal adın (opsiyonel)"
                    className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                {packError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200"
                  >
                    <WarningCircle
                      size={16}
                      className="mt-0.5 shrink-0 text-red-400"
                    />
                    <span>{packError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!topic.trim() || generatingPack}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {generatingPack ? (
                    <>
                      <SpinnerGap
                        size={17}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                      <span>Video Paketi Hazırlanıyor...</span>
                    </>
                  ) : (
                    <>
                      <Sparkle size={17} weight="fill" aria-hidden="true" />
                      <span>Video Paketi Oluştur</span>
                    </>
                  )}
                </button>
              </form>
            </section>

            {/* Right Production Canvas */}
            <section className="min-w-0 flex-1 space-y-5">
              {!pack && !generatingPack && (
                <div className="flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-6 text-center sm:p-10">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
                    <FilmSlate size={28} aria-hidden="true" />
                  </div>
                  <h1 className="text-xl font-semibold text-slate-100">
                    Fikirden Hazır YouTube Videosuna — Tek Ekranda
                  </h1>
                  <p className="mt-2 max-w-lg text-xs leading-relaxed text-slate-400">
                    Konunu yaz: Vektor AI,{" "}
                    <code className="rounded bg-[#131d33] px-1.5 py-0.5 font-mono text-sky-300">
                      youtube-agent-skill
                    </code>{" "}
                    kurallarıyla 5 skorlu kanca, başlık/kapak paketi, sahne
                    senaryosu, Cloudflare FLUX sahne görselleri ve doğrudan
                    indirilebilir Ken Burns animasyonlu{" "}
                    <strong>.webm video + .srt altyazı</strong> üretsin.
                  </p>

                  <div className="mt-6 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {VIDEO_IDEA_STARTERS.map((idea) => (
                      <button
                        key={idea.title}
                        type="button"
                        onClick={() =>
                          void generateVideoPack({
                            topic: idea.topic,
                            format: idea.format,
                            styleId: idea.styleId,
                          })
                        }
                        className="cursor-pointer rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-3.5 text-left transition-colors hover:border-emerald-500/45 hover:bg-[#111b31]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100">
                            {idea.title}
                          </span>
                          <span className="rounded bg-[#152036] px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                            {idea.format === "shorts" ? "9:16" : "16:9"}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                          {idea.topic}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {generatingPack && (
                <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-8 text-center">
                  <SpinnerGap
                    size={32}
                    className="mb-3 animate-spin text-emerald-400"
                  />
                  <p className="text-base font-semibold text-slate-100">
                    YouTube Agent Video Paketi Hazırlanıyor...
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    5 kanca skorlanıyor, başlık/kapak analizi yapılıyor ve
                    sahne senaryosu oluşturuluyor.
                  </p>
                </div>
              )}

              {pack && !generatingPack && (
                <>
                  {/* Package Header & Batch Visual CTA */}
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                          Başlık Skoru: {pack.titleLint.score}/100
                        </span>
                        <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-300">
                          Kapak Yazısı: {pack.thumbnailText}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {pack.modelUsed}
                        </span>
                      </div>
                      <h2 className="mt-2 text-lg font-semibold text-slate-50">
                        {pack.title}
                      </h2>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(batchProgress)}
                      onClick={() => void handleGenerateAllVisuals()}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-65"
                    >
                      {batchProgress ? (
                        <>
                          <SpinnerGap
                            size={15}
                            className="animate-spin"
                            aria-hidden="true"
                          />
                          <span>
                            Görseller Üretiliyor ({batchProgress.done}/
                            {batchProgress.total})
                          </span>
                        </>
                      ) : (
                        <>
                          <MagicWand size={15} weight="fill" aria-hidden="true" />
                          <span>Tüm Sahne Görsellerini + Kapağı Üret (FLUX)</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Live Canvas Video Player + Export */}
                  <VideoPreviewPlayer
                    pack={pack}
                    channelWatermark={channelWatermark}
                  />

                  {/* Scene-by-Scene Storyboard Editor */}
                  <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <SlidersHorizontal
                          size={16}
                          className="text-sky-400"
                          aria-hidden="true"
                        />
                        <span>Sahne Sahne Düzenleyici ({pack.scenes.length} Sahne)</span>
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        Metin veya süre değişiklikleri videoda anında güncellenir
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                      {pack.scenes.map((scene) => {
                        const isGen = loadingSceneId === scene.id;
                        return (
                          <div
                            key={scene.id}
                            className="flex flex-col gap-3 rounded-xl border border-[#1e2c48] bg-[#0a101f] p-4"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                                Sahne {scene.index} · {scene.beat}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <label className="flex items-center gap-1 text-[11px] text-slate-400">
                                  <span>Süre:</span>
                                  <input
                                    type="number"
                                    min={3}
                                    max={20}
                                    value={scene.durationSec}
                                    onChange={(e) =>
                                      updateSceneField(
                                        scene.id,
                                        "durationSec",
                                        Math.max(
                                          3,
                                          Math.min(20, Number(e.target.value) || 5)
                                        )
                                      )
                                    }
                                    className="w-12 rounded-md border border-[#243454] bg-[#090d16] px-1.5 py-0.5 text-center font-mono text-xs text-slate-100"
                                  />
                                  <span>sn</span>
                                </label>
                              </div>
                            </div>

                            {/* Scene Image Row */}
                            <div className="flex items-start gap-3">
                              <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-[#243557] bg-[#070b14]">
                                {scene.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={scene.imageUrl}
                                    alt={`Sahne ${scene.index}`}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center text-[10px] text-slate-500">
                                    <ImageSquare size={20} className="mb-1" />
                                    <span>Görsel yok</span>
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-2">
                                <input
                                  type="text"
                                  value={scene.onScreenText}
                                  onChange={(e) =>
                                    updateSceneField(
                                      scene.id,
                                      "onScreenText",
                                      e.target.value
                                    )
                                  }
                                  aria-label={`Sahne ${scene.index} ekran yazısı`}
                                  placeholder="Ekran başlığı..."
                                  className="w-full rounded-lg border border-[#243454] bg-[#090d16] px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:border-sky-400 focus:outline-none"
                                />
                                <textarea
                                  rows={2}
                                  value={scene.narration}
                                  onChange={(e) =>
                                    updateSceneField(
                                      scene.id,
                                      "narration",
                                      e.target.value
                                    )
                                  }
                                  aria-label={`Sahne ${scene.index} seslendirme metni`}
                                  placeholder="Seslendirme / altyazı..."
                                  className="w-full resize-none rounded-lg border border-[#243454] bg-[#090d16] px-2.5 py-1.5 text-xs text-slate-300 focus:border-sky-400 focus:outline-none"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#18233a] pt-2.5">
                              <button
                                type="button"
                                disabled={isGen || Boolean(batchProgress)}
                                onClick={() =>
                                  void handleGenerateSceneImage(scene)
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/12 px-2.5 py-1 text-[11px] font-medium text-sky-200 transition-colors hover:bg-sky-500/20 disabled:opacity-50"
                              >
                                {isGen ? (
                                  <>
                                    <SpinnerGap
                                      size={12}
                                      className="animate-spin"
                                    />
                                    <span>Üretiliyor...</span>
                                  </>
                                ) : (
                                  <>
                                    <Sparkle size={12} weight="fill" />
                                    <span>
                                      {scene.imageUrl
                                        ? "Görseli Yenile"
                                        : "FLUX Görsel Üret"}
                                    </span>
                                  </>
                                )}
                              </button>

                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1 text-[11px] text-slate-300 hover:border-[#354c78] hover:text-white">
                                <UploadSimple size={12} />
                                <span>Kendi Görselini Yükle</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) =>
                                    handleUploadSceneImage(scene.id, e)
                                  }
                                  className="hidden"
                                />
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Thumbnail + Scored Hooks + SEO Row */}
                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    {/* Thumbnail Card */}
                    <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-slate-100">
                          YouTube Kapak (Thumbnail 16:9)
                        </h3>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={loadingThumb || Boolean(batchProgress)}
                            onClick={() => void handleGenerateThumbnail()}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/12 px-2.5 py-1 text-xs font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                          >
                            {loadingThumb ? (
                              <SpinnerGap size={13} className="animate-spin" />
                            ) : (
                              <Sparkle size={13} weight="fill" />
                            )}
                            <span>{pack.thumbnailUrl ? "Yenile" : "Üret"}</span>
                          </button>
                          {pack.thumbnailUrl && (
                            <button
                              type="button"
                              onClick={handleDownloadThumbnail}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                            >
                              <DownloadSimple size={13} weight="bold" />
                              <span>İndir</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-[#22314f] bg-[#070b14]">
                        {pack.thumbnailUrl ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={pack.thumbnailUrl}
                              alt="YouTube Kapak"
                              className="h-full w-full object-cover"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                            <span className="pointer-events-none absolute bottom-4 left-4 rounded-lg bg-black/70 px-3 py-1.5 text-xl font-extrabold tracking-tight text-white uppercase shadow-lg sm:text-2xl">
                              {pack.thumbnailText}
                            </span>
                          </>
                        ) : (
                          <div className="p-4 text-center text-xs text-slate-500">
                            <p className="font-mono text-sm font-bold text-slate-300">
                              {pack.thumbnailText}
                            </p>
                            <p className="mt-1">
                              Üret butonuna basarak 16:9 kapak görseli oluştur.
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1 text-xs text-slate-400">
                        {pack.titleLint.good.slice(0, 2).map((g, i) => (
                          <p key={i} className="text-emerald-300">
                            ✓ {g}
                          </p>
                        ))}
                        {pack.titleLint.issues.slice(0, 2).map((iss, i) => (
                          <p key={i} className="text-amber-300">
                            ! {iss.message}
                          </p>
                        ))}
                      </div>
                    </div>

                    {/* Top 5 Scored Hooks + SEO */}
                    <div className="space-y-5">
                      <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
                        <h3 className="mb-3 text-sm font-semibold text-slate-100">
                          En Güçlü 5 Açılış Kancası (Hookscore)
                        </h3>
                        <div className="space-y-2">
                          {pack.hooks.map((h, i) => (
                            <div
                              key={i}
                              className="rounded-xl border border-[#1d2b46] bg-[#0a101f] p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] text-sky-300">
                                  #{i + 1} · {h.formulaName}
                                </span>
                                <span
                                  className={cn(
                                    "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                                    h.verdict >= 70
                                      ? "bg-emerald-500/15 text-emerald-300"
                                      : "bg-amber-500/15 text-amber-200"
                                  )}
                                >
                                  {h.verdict}/100
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-slate-200">
                                {h.hook}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-slate-100">
                            SEO Açıklama, Bölümler &amp; Etiketler
                          </h3>
                          <button
                            type="button"
                            onClick={() => void handleCopySeo()}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1 text-xs text-slate-200 hover:border-sky-400/50"
                          >
                            {copiedSeo ? (
                              <>
                                <Check size={13} className="text-emerald-400" />
                                <span>Kopyalandı</span>
                              </>
                            ) : (
                              <>
                                <Copy size={13} />
                                <span>Hepsini Kopyala</span>
                              </>
                            )}
                          </button>
                        </div>

                        <p className="text-xs leading-relaxed text-slate-300">
                          {pack.seo.description}
                        </p>

                        <div className="rounded-xl border border-[#1c2842] bg-[#090d16] p-3 font-mono text-[11px] text-slate-300">
                          {pack.chapters.map((c) => (
                            <div key={c.label}>
                              {c.label} {c.title}
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {pack.seo.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md border border-[#22314f] bg-[#11192c] px-2 py-0.5 text-[11px] text-slate-300"
                            >
                              #{tag.replace(/^#/, "")}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: 11 YOUTUBE AGENT SKILLS */}
        {activeTab === "skills" && (
          <YouTubeSkillsPanel
            voiceProfile={voiceProfile}
            onSaveVoiceProfile={handleSaveVoice}
          />
        )}

        {/* TAB 3: INSTANT ANALYZERS */}
        {activeTab === "tools" && <YouTubeAnalyzersPanel />}
      </main>
    </div>
  );
}
