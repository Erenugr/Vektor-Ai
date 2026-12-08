"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Code,
  Copy,
  DownloadSimple,
  FilmSlate,
  FolderOpen,
  ImageSquare,
  Infinity as InfinityIcon,
  MagicWand,
  MicrophoneStage,
  MusicNotes,
  Plus,
  SlidersHorizontal,
  Sparkle,
  SpinnerGap,
  Trash,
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
  deleteVideoProject,
  listVideoProjects,
  saveVideoProject,
  type SavedVideoProject,
} from "@/lib/storage/video-projects";
import {
  DEFAULT_VOICE_PROFILE,
  loadVoiceProfile,
  saveVoiceProfile,
} from "@/lib/youtube/skills";
import {
  MUSIC_PRESETS,
  SUBTITLE_THEMES,
  TRANSITION_STYLES,
  renderThumbnailWithTextPng,
  type MusicPresetId,
  type SubtitleThemeId,
  type TransitionStyleId,
} from "@/lib/youtube/video-renderer";
import { cn, createClientId } from "@/lib/utils";

type StudioTab = "creator" | "skills" | "tools";

function normalizePackModelLabel(name?: string): string {
  if (!name) return "Vektor AI";
  if (name.startsWith("Vektor ")) return name;
  const lower = name.toLowerCase();
  if (lower.includes("flash-lite")) return "Vektor Flash";
  if (lower.includes("gemini")) return "Vektor Pro";
  if (lower.includes("qwen")) return "Vektor Pulse";
  if (lower.includes("120b")) return "Vektor Prime";
  if (lower.includes("20b")) return "Vektor Air";
  if (lower.includes("550b")) return "Vektor Codex";
  if (lower.includes("lightning")) return "Vektor Ultra";
  if (lower.includes("flint")) return "Vektor Spark";
  return "Vektor AI";
}

const NARRATOR_VOICES = [
  { id: "Kore", label: "Vektor Aria — Net & Profesyonel (Kadın)" },
  { id: "Puck", label: "Vektor Atlas — Enerjik & Akıcı (Erkek)" },
  { id: "Charon", label: "Vektor Bariton — Derin Belgesel (Erkek)" },
  { id: "Aoede", label: "Vektor Mira — Sıcak Hikâye (Kadın)" },
  { id: "Fenrir", label: "Vektor Titan — Güçlü & Dinamik (Erkek)" },
  { id: "Zephyr", label: "Vektor Nova — Modern & Hızlı (Kadın)" },
];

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

function reindexScenes(scenes: VideoScene[]): VideoScene[] {
  return scenes.map((s, i) => ({ ...s, index: i + 1 }));
}

export function YouTubeStudio() {
  const [activeTab, setActiveTab] = useState<StudioTab>("creator");
  const [voiceProfile, setVoiceProfile] = useState(DEFAULT_VOICE_PROFILE);

  // Creator form state
  const [topic, setTopic] = useState("");
  const [format, setFormat] = useState<"shorts" | "landscape">("shorts");
  const [language, setLanguage] = useState<"tr" | "en">("tr");
  const [styleId, setStyleId] = useState<ImageStyleId>("cinematic");
  const [sceneCount, setSceneCount] = useState<number>(4);
  const [voiceId, setVoiceId] = useState<string>("Kore");
  const [subtitleTheme, setSubtitleTheme] = useState<SubtitleThemeId>("vektor");
  const [transitionStyle, setTransitionStyle] =
    useState<TransitionStyleId>("crossfade");
  const [musicPreset, setMusicPreset] = useState<MusicPresetId>("cinematic");
  const [customMusicUrl, setCustomMusicUrl] = useState<string | null>(null);
  const [customMusicName, setCustomMusicName] = useState<string | null>(null);
  const [channelWatermark, setChannelWatermark] = useState("VEKTOR AI");

  const [generatingPack, setGeneratingPack] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);
  const [pack, setPack] = useState<VideoPackResponse | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedVideoProject[]>([]);

  // Generation progress states
  const [batchStatus, setBatchStatus] = useState<{
    label: string;
    done: number;
    total: number;
  } | null>(null);
  const [loadingSceneImageId, setLoadingSceneImageId] = useState<string | null>(
    null
  );
  const [loadingSceneAudioId, setLoadingSceneAudioId] = useState<string | null>(
    null
  );
  const [loadingThumb, setLoadingThumb] = useState(false);
  const [copiedSeo, setCopiedSeo] = useState(false);

  // Bootstrap saved voice profile & IndexedDB projects
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setVoiceProfile(loadVoiceProfile());
    });
    listVideoProjects().then((items) => {
      if (active) setSavedProjects(items);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-save active project to IndexedDB whenever pack or render settings change
  useEffect(() => {
    if (!pack) return;
    const project: SavedVideoProject = {
      id: pack.id,
      pack,
      channelWatermark,
      voiceId,
      subtitleTheme,
      transitionStyle,
      musicPreset,
      updatedAt: new Date().toISOString(),
    };
    const timer = window.setTimeout(() => {
      void saveVideoProject(project).then(() => {
        setSavedProjects((prev) => [
          project,
          ...prev.filter((p) => p.id !== project.id),
        ]);
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    pack,
    channelWatermark,
    voiceId,
    subtitleTheme,
    transitionStyle,
    musicPreset,
  ]);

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

  async function callTtsApi(
    text: string
  ): Promise<{ audioUrl: string; durationSec: number } | null> {
    const res = await fetch("/api/youtube/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        voice: voiceId,
        language: pack?.language ?? language,
      }),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        errData.error ?? `Seslendirme üretilemedi (HTTP ${res.status})`
      );
    }
    const data = (await res.json()) as {
      audioUrl?: string;
      durationSec?: number;
    };
    if (!data.audioUrl) return null;
    return {
      audioUrl: data.audioUrl,
      durationSec: data.durationSec ?? 5,
    };
  }

  async function handleGenerateSceneImage(scene: VideoScene) {
    if (!pack || loadingSceneImageId || batchStatus) return;
    setPackError(null);
    setLoadingSceneImageId(scene.id);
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
      setLoadingSceneImageId(null);
    }
  }

  async function handleGenerateSceneAudio(scene: VideoScene) {
    if (!pack || loadingSceneAudioId || batchStatus) return;
    setPackError(null);
    setLoadingSceneAudioId(scene.id);
    try {
      const result = await callTtsApi(scene.narration);
      if (result) {
        const syncedDuration = Math.max(
          3,
          Math.ceil(result.durationSec + 0.4)
        );
        setPack((prev) =>
          prev
            ? {
                ...prev,
                scenes: prev.scenes.map((s) =>
                  s.id === scene.id
                    ? {
                        ...s,
                        audioUrl: result.audioUrl,
                        audioDurationSec: result.durationSec,
                        durationSec: syncedDuration,
                      }
                    : s
                ),
              }
            : prev
        );
      }
    } catch (err) {
      setPackError(
        err instanceof Error ? err.message : "AI seslendirme üretilemedi."
      );
    } finally {
      setLoadingSceneAudioId(null);
    }
  }

  async function handleGenerateThumbnail() {
    if (!pack || loadingThumb || batchStatus) return;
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

  async function handleProduceEverything(includeAudio: boolean) {
    if (!pack || batchStatus) return;
    setPackError(null);

    const ratio: AspectRatioId = pack.format === "shorts" ? "9:16" : "16:9";
    const missingImages = pack.scenes.filter((s) => !s.imageUrl);
    const missingAudios = includeAudio
      ? pack.scenes.filter((s) => !s.audioUrl)
      : [];
    const needsThumb = !pack.thumbnailUrl;

    const total =
      missingImages.length + missingAudios.length + (needsThumb ? 1 : 0);
    if (total === 0) return;

    let done = 0;
    setBatchStatus({
      label: includeAudio ? "Görsel + AI Ses üretiliyor" : "Görseller üretiliyor",
      done: 0,
      total,
    });

    try {
      // 1. Generate missing scene visuals in fast pairs of 2
      for (let i = 0; i < missingImages.length; i += 2) {
        const chunk = missingImages.slice(i, i + 2);
        await Promise.all(
          chunk.map(async (scene) => {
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
            done += 1;
            setBatchStatus({
              label: "Vektor Vision görselleri işleniyor",
              done,
              total,
            });
          })
        );
      }

      // 2. Generate thumbnail if missing
      if (needsThumb) {
        const thumbUrl = await callImageApi(pack.thumbnailPrompt, "16:9");
        if (thumbUrl) {
          setPack((prev) =>
            prev ? { ...prev, thumbnailUrl: thumbUrl } : prev
          );
        }
        done += 1;
        setBatchStatus({ label: "Kapak görseli hazır", done, total });
      }

      // 3. Generate Gemini Neural TTS voiceovers (auto-syncing scene durations!)
      for (const scene of missingAudios) {
        setBatchStatus({
          label: `Sahne ${scene.index} AI seslendiriliyor`,
          done,
          total,
        });
        const tts = await callTtsApi(scene.narration);
        if (tts) {
          const syncedDuration = Math.max(3, Math.ceil(tts.durationSec + 0.4));
          setPack((prev) =>
            prev
              ? {
                  ...prev,
                  scenes: prev.scenes.map((s) =>
                    s.id === scene.id
                      ? {
                          ...s,
                          audioUrl: tts.audioUrl,
                          audioDurationSec: tts.durationSec,
                          durationSec: syncedDuration,
                        }
                      : s
                  ),
                }
              : prev
          );
        }
        done += 1;
        setBatchStatus({ label: "AI seslendirme devam ediyor", done, total });
      }
    } catch (err) {
      setPackError(
        err instanceof Error
          ? err.message
          : "Üretim sırasında beklenmeyen bir hata oluştu."
      );
    } finally {
      setBatchStatus(null);
    }
  }

  async function handleGenerateAllVoicesOnly() {
    if (!pack || batchStatus) return;
    setPackError(null);
    const total = pack.scenes.length;
    let done = 0;
    setBatchStatus({ label: "AI seslendirme üretiliyor", done: 0, total });

    try {
      for (const scene of pack.scenes) {
        const tts = await callTtsApi(scene.narration);
        if (tts) {
          const syncedDuration = Math.max(3, Math.ceil(tts.durationSec + 0.4));
          setPack((prev) =>
            prev
              ? {
                  ...prev,
                  scenes: prev.scenes.map((s) =>
                    s.id === scene.id
                      ? {
                          ...s,
                          audioUrl: tts.audioUrl,
                          audioDurationSec: tts.durationSec,
                          durationSec: syncedDuration,
                        }
                      : s
                  ),
                }
              : prev
          );
        }
        done += 1;
        setBatchStatus({ label: "AI seslendirme üretiliyor", done, total });
      }
    } catch (err) {
      setPackError(
        err instanceof Error ? err.message : "AI seslendirme üretilemedi."
      );
    } finally {
      setBatchStatus(null);
    }
  }

  function handleAddScene() {
    if (!pack) return;
    const nextIdx = pack.scenes.length + 1;
    const newScene: VideoScene = {
      id: createClientId(),
      index: nextIdx,
      beat: `Sahne ${nextIdx}`,
      durationSec: 6,
      onScreenText: "YENİ SAHNE BAŞLIĞI",
      narration: "Bu sahne için seslendirme metnini buraya yazabilirsin.",
      visualPrompt: `Cinematic atmospheric scene related to ${pack.topic}, dramatic lighting, high detail, no text`,
    };
    setPack({
      ...pack,
      scenes: [...pack.scenes, newScene],
    });
  }

  function handleDeleteScene(sceneId: string) {
    if (!pack || pack.scenes.length <= 1) return;
    setPack({
      ...pack,
      scenes: reindexScenes(pack.scenes.filter((s) => s.id !== sceneId)),
    });
  }

  function handleMoveScene(idx: number, delta: -1 | 1) {
    if (!pack) return;
    const target = idx + delta;
    if (target < 0 || target >= pack.scenes.length) return;
    const copy = [...pack.scenes];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setPack({
      ...pack,
      scenes: reindexScenes(copy),
    });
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

  function handleUploadCustomMusic(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomMusicUrl(reader.result);
        setCustomMusicName(file.name);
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

  async function handleDownloadBakedThumbnail() {
    if (!pack?.thumbnailUrl) return;
    try {
      const themeAccent =
        SUBTITLE_THEMES.find((t) => t.id === subtitleTheme)?.accent ?? "#22c55e";
      const blob = await renderThumbnailWithTextPng(
        pack.thumbnailUrl,
        pack.thumbnailText,
        themeAccent
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "vektor-youtube-kapak-1280x720.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setPackError("Yazılı kapak görseli dışa aktarılamadı.");
    }
  }

  function handleLoadProject(proj: SavedVideoProject) {
    setPack(proj.pack);
    setTopic(proj.pack.topic);
    setFormat(proj.pack.format);
    setLanguage(proj.pack.language);
    setChannelWatermark(proj.channelWatermark);
    setVoiceId(proj.voiceId);
    setSubtitleTheme(proj.subtitleTheme);
    setTransitionStyle(proj.transitionStyle);
    setMusicPreset(proj.musicPreset);
    setActiveTab("creator");
  }

  async function handleDeleteProject(id: string) {
    await deleteVideoProject(id);
    setSavedProjects((prev) => prev.filter((p) => p.id !== id));
    if (pack?.id === id) setPack(null);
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
      // Ignore clipboard failure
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
              Vektor Video
            </span>
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
              <InfinityIcon size={12} aria-hidden="true" />
              SINIRSIZ
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/studio"
            className="hidden items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-emerald-500/45 hover:text-emerald-200 sm:inline-flex"
          >
            <ImageSquare size={14} aria-hidden="true" />
            <span>Vektor Vision</span>
          </Link>
          <Link
            href="/plus?from=codex"
            className="hidden items-center gap-1.5 rounded-xl border border-violet-500/35 bg-[#141933] px-3 py-1.5 text-xs font-medium text-violet-200 transition-colors hover:border-violet-400/60 hover:text-white sm:inline-flex"
          >
            <Code size={14} aria-hidden="true" />
            <span>Vektor Codex</span>
            <span className="rounded bg-violet-500/25 px-1 py-0.5 font-mono text-[9px] text-violet-200">
              PLUS
            </span>
          </Link>
          <Link
            href="/status"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:border-emerald-500/45"
          >
            <InfinityIcon size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Sınırsız</span>
          </Link>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 sm:p-6">
        {/* Top Tabs */}
        <div
          role="tablist"
          aria-label="Vektor Video Stüdyosu bölümleri"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-2"
        >
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                {
                  id: "creator",
                  label: "Tek Tıkla Video Üret",
                  icon: VideoCamera,
                  badge: "Ses + Görsel + MP4",
                },
                {
                  id: "skills",
                  label: "11 Video Becerisi",
                  icon: MagicWand,
                  badge: "Kanal Sesi",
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
            Vektor Voice · Vektor Vision · Karaoke · Sınırsız Sahne
          </span>
        </div>

        {/* TAB 1: PRO VIDEO CREATOR */}
        {activeTab === "creator" && (
          <div className="flex flex-col gap-6 lg:flex-row">
            {/* Left Creation + Style + Projects Column */}
            <section className="w-full shrink-0 space-y-4 lg:w-[395px]">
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
                    rows={3}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Örn: Mariana Çukuru'nda yaşayan en ilginç 5 deniz canlısı hakkında sürükleyici belgesel..."
                    className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                {/* Format, Language & Scene Count (up to 12 initially + unlimited manual add) */}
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
                      Dil &amp; Başlangıç Sahne
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        aria-label="Video dili"
                        value={language}
                        onChange={(e) =>
                          setLanguage(e.target.value as "tr" | "en")
                        }
                        className="rounded-xl border border-[#243454] bg-[#090d16] px-2 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                      >
                        <option value="tr">Türkçe</option>
                        <option value="en">English</option>
                      </select>
                      <select
                        aria-label="Sahne sayısı"
                        value={sceneCount}
                        onChange={(e) => setSceneCount(Number(e.target.value))}
                        className="rounded-xl border border-[#243454] bg-[#090d16] px-2 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                      >
                        <option value={4}>4 Sahne</option>
                        <option value={6}>6 Sahne</option>
                        <option value={8}>8 Sahne</option>
                        <option value={10}>10 Sahne</option>
                        <option value={12}>12 Sahne</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* AI Narrator Voice */}
                <div>
                  <label
                    htmlFor="yt-voice-select"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200"
                  >
                    <MicrophoneStage
                      size={14}
                      className="text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Vektor Voice (AI Anlatıcı Sesi)</span>
                  </label>
                  <select
                    id="yt-voice-select"
                    value={voiceId}
                    onChange={(e) => setVoiceId(e.target.value)}
                    className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                  >
                    {NARRATOR_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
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

                {/* Subtitle Theme + Transition */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="yt-sub-theme"
                      className="mb-1 block text-xs font-semibold text-slate-200"
                    >
                      Karaoke Altyazı Stili
                    </label>
                    <select
                      id="yt-sub-theme"
                      value={subtitleTheme}
                      onChange={(e) =>
                        setSubtitleTheme(e.target.value as SubtitleThemeId)
                      }
                      className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-2.5 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                    >
                      {SUBTITLE_THEMES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="yt-transition"
                      className="mb-1 block text-xs font-semibold text-slate-200"
                    >
                      Sahne Geçişi
                    </label>
                    <select
                      id="yt-transition"
                      value={transitionStyle}
                      onChange={(e) =>
                        setTransitionStyle(e.target.value as TransitionStyleId)
                      }
                      className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-2.5 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                    >
                      {TRANSITION_STYLES.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Background Music */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="yt-music"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-200"
                    >
                      <MusicNotes
                        size={14}
                        className="text-sky-400"
                        aria-hidden="true"
                      />
                      <span>Arka Plan Müziği</span>
                    </label>
                    <label className="cursor-pointer text-[11px] font-medium text-sky-300 hover:text-sky-200">
                      {customMusicName ? "Müzik Değiştir" : "+ MP3/WAV Yükle"}
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={handleUploadCustomMusic}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <select
                    id="yt-music"
                    value={musicPreset}
                    onChange={(e) => {
                      setCustomMusicUrl(null);
                      setCustomMusicName(null);
                      setMusicPreset(e.target.value as MusicPresetId);
                    }}
                    className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                  >
                    {MUSIC_PRESETS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} — {m.desc}
                      </option>
                    ))}
                  </select>
                  {customMusicName && (
                    <div className="mt-1.5 flex items-center justify-between rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-200">
                      <span className="truncate">Özel: {customMusicName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomMusicUrl(null);
                          setCustomMusicName(null);
                        }}
                        className="ml-2 cursor-pointer text-xs text-slate-300 hover:text-white"
                      >
                        Kaldır
                      </button>
                    </div>
                  )}
                </div>

                {/* Watermark */}
                <div>
                  <label
                    htmlFor="yt-watermark"
                    className="mb-1 block text-xs font-semibold text-slate-200"
                  >
                    Kanal Filigranı
                  </label>
                  <input
                    id="yt-watermark"
                    type="text"
                    maxLength={28}
                    value={channelWatermark}
                    onChange={(e) => setChannelWatermark(e.target.value)}
                    placeholder="Kanal adın (boş bırakılabilir)"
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

              {/* Saved Video Projects (IndexedDB) */}
              {savedProjects.length > 0 && (
                <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                      <FolderOpen
                        size={15}
                        className="text-sky-400"
                        aria-hidden="true"
                      />
                      <span>Kayıtlı Projelerim ({savedProjects.length})</span>
                    </h2>
                  </div>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {savedProjects.map((proj) => {
                      const active = pack?.id === proj.id;
                      return (
                        <div
                          key={proj.id}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors",
                            active
                              ? "border-emerald-500/45 bg-[#15223d]"
                              : "border-[#1d2b46] bg-[#0a101f] hover:border-[#314772]"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => handleLoadProject(proj)}
                            className="min-w-0 flex-1 cursor-pointer text-left"
                          >
                            <p className="truncate text-xs font-medium text-slate-100">
                              {proj.pack.title}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">
                              {proj.pack.format === "shorts" ? "9:16" : "16:9"} ·{" "}
                              {proj.pack.scenes.length} sahne
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProject(proj.id)}
                            aria-label={`${proj.pack.title} projesini sil`}
                            className="cursor-pointer rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-300"
                          >
                            <Trash size={13} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Right Production Canvas */}
            <section className="min-w-0 flex-1 space-y-5">
              {!pack && !generatingPack && (
                <div className="flex min-h-[480px] flex-col items-center justify-center rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-6 text-center sm:p-10">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
                    <FilmSlate size={28} aria-hidden="true" />
                  </div>
                  <h1 className="text-xl font-semibold text-slate-100">
                    Vektor Video — Sınırsız Ses, Görsel ve Kurgu Stüdyosu
                  </h1>
                  <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-400">
                    Konunu yaz: Vektor AI, <strong>12+ sınırsız sahneli</strong>{" "}
                    senaryo, <strong>Vektor Vision sahne görselleri</strong>,{" "}
                    <strong>Vektor Voice Türkçe seslendirme</strong>, telifsiz
                    arka plan müziği ve karaoke altyazıları tek dosyada
                    birleştirip indirilebilir sesli video üretsin.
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
                    Vektor Video Paketi Hazırlanıyor...
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    5 kanca skorlanıyor, başlık/kapak analizi yapılıyor ve{" "}
                    {sceneCount} sahnelik senaryo oluşturuluyor.
                  </p>
                </div>
              )}

              {pack && !generatingPack && (
                <>
                  {/* Package Header & Full Auto-Production CTAs */}
                  <div className="space-y-3 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                            Başlık Skoru: {pack.titleLint.score}/100
                          </span>
                          <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-300">
                            Kapak: {pack.thumbnailText}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {pack.scenes.length} sahne ·{" "}
                            {normalizePackModelLabel(pack.modelUsed)}
                          </span>
                        </div>
                        <h2 className="mt-2 text-lg font-semibold text-slate-50">
                          {pack.title}
                        </h2>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={Boolean(batchStatus)}
                        onClick={() => void handleProduceEverything(true)}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-65"
                      >
                        {batchStatus ? (
                          <>
                            <SpinnerGap
                              size={15}
                              className="animate-spin"
                              aria-hidden="true"
                            />
                            <span>
                              {batchStatus.label} ({batchStatus.done}/
                              {batchStatus.total})
                            </span>
                          </>
                        ) : (
                          <>
                            <MagicWand
                              size={15}
                              weight="fill"
                              aria-hidden="true"
                            />
                            <span>
                              Hepsini Üret (Vektor Vision + Vektor Voice + Kapak)
                            </span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(batchStatus)}
                        onClick={() => void handleProduceEverything(false)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/12 px-3 py-2 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/20 disabled:opacity-50"
                      >
                        <ImageSquare size={14} aria-hidden="true" />
                        <span>Sadece Görselleri Üret</span>
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(batchStatus)}
                        onClick={() => void handleGenerateAllVoicesOnly()}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <MicrophoneStage size={14} aria-hidden="true" />
                        <span>Tüm AI Sesleri Üret ({voiceId})</span>
                      </button>
                    </div>
                  </div>

                  {/* Live Audio+Video Canvas Player & Export */}
                  <VideoPreviewPlayer
                    pack={pack}
                    channelWatermark={channelWatermark}
                    subtitleTheme={subtitleTheme}
                    transitionStyle={transitionStyle}
                    musicPreset={musicPreset}
                    customMusicUrl={customMusicUrl}
                  />

                  {/* Unlimited Scene Storyboard Manager */}
                  <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <SlidersHorizontal
                          size={16}
                          className="text-sky-400"
                          aria-hidden="true"
                        />
                        <span>
                          Sahne Sahne Düzenleyici ({pack.scenes.length} Sahne)
                        </span>
                      </h3>
                      <button
                        type="button"
                        onClick={handleAddScene}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500 hover:text-slate-950"
                      >
                        <Plus size={14} weight="bold" aria-hidden="true" />
                        <span>Yeni Sahne Ekle</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                      {pack.scenes.map((scene, idx) => {
                        const isImgGen = loadingSceneImageId === scene.id;
                        const isAudGen = loadingSceneAudioId === scene.id;
                        return (
                          <div
                            key={scene.id}
                            className="flex flex-col gap-3 rounded-xl border border-[#1e2c48] bg-[#0a101f] p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                                  #{scene.index}
                                </span>
                                <input
                                  type="text"
                                  value={scene.beat}
                                  onChange={(e) =>
                                    updateSceneField(
                                      scene.id,
                                      "beat",
                                      e.target.value
                                    )
                                  }
                                  aria-label={`Sahne ${scene.index} etiketi`}
                                  className="w-28 rounded-md border border-[#22314f] bg-[#090d16] px-2 py-0.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
                                />
                              </div>

                              <div className="flex items-center gap-1">
                                <label className="flex items-center gap-1 text-[11px] text-slate-400">
                                  <input
                                    type="number"
                                    min={2}
                                    max={60}
                                    value={scene.durationSec}
                                    onChange={(e) =>
                                      updateSceneField(
                                        scene.id,
                                        "durationSec",
                                        Math.max(
                                          2,
                                          Math.min(60, Number(e.target.value) || 5)
                                        )
                                      )
                                    }
                                    className="w-12 rounded-md border border-[#243454] bg-[#090d16] px-1.5 py-0.5 text-center font-mono text-xs text-slate-100"
                                  />
                                  <span>sn</span>
                                </label>

                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveScene(idx, -1)}
                                  aria-label="Sahneyi yukarı taşı"
                                  className="cursor-pointer rounded p-1 text-slate-400 hover:bg-[#18243f] hover:text-white disabled:opacity-30"
                                >
                                  <ArrowUp size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === pack.scenes.length - 1}
                                  onClick={() => handleMoveScene(idx, 1)}
                                  aria-label="Sahneyi aşağı taşı"
                                  className="cursor-pointer rounded p-1 text-slate-400 hover:bg-[#18243f] hover:text-white disabled:opacity-30"
                                >
                                  <ArrowDown size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={pack.scenes.length <= 1}
                                  onClick={() => handleDeleteScene(scene.id)}
                                  aria-label="Sahneyi sil"
                                  className="cursor-pointer rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-300 disabled:opacity-30"
                                >
                                  <Trash size={13} aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            {/* Scene Image & Text */}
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

                            {/* Scene Audio Preview if generated */}
                            {scene.audioUrl && (
                              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-2.5 py-1.5">
                                <audio
                                  controls
                                  src={scene.audioUrl}
                                  className="h-7 w-full"
                                />
                              </div>
                            )}

                            {/* Per-scene Actions */}
                            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#18233a] pt-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isImgGen || Boolean(batchStatus)}
                                  onClick={() =>
                                    void handleGenerateSceneImage(scene)
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/12 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                                >
                                  {isImgGen ? (
                                    <SpinnerGap
                                      size={12}
                                      className="animate-spin"
                                    />
                                  ) : (
                                    <Sparkle size={12} weight="fill" />
                                  )}
                                  <span>
                                    {scene.imageUrl
                                      ? "Görsel Yenile"
                                      : "Görsel Üret"}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isAudGen || Boolean(batchStatus)}
                                  onClick={() =>
                                    void handleGenerateSceneAudio(scene)
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                                >
                                  {isAudGen ? (
                                    <SpinnerGap
                                      size={12}
                                      className="animate-spin"
                                    />
                                  ) : (
                                    <MicrophoneStage size={12} />
                                  )}
                                  <span>
                                    {scene.audioUrl
                                      ? "Sesi Yenile"
                                      : "AI Seslendir"}
                                  </span>
                                </button>
                              </div>

                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2 py-1 text-[11px] text-slate-300 hover:border-[#354c78] hover:text-white">
                                <UploadSimple size={12} />
                                <span>Yükle</span>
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

                  {/* Thumbnail + Scored Hooks + SEO */}
                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    {/* Baked-in 1280x720 Thumbnail Card */}
                    <div className="space-y-3 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-100">
                          YouTube Kapak (1280×720 PNG)
                        </h3>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={loadingThumb || Boolean(batchStatus)}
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
                              onClick={() =>
                                void handleDownloadBakedThumbnail()
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                            >
                              <DownloadSimple size={13} weight="bold" />
                              <span>Yazılı PNG İndir</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <input
                        type="text"
                        value={pack.thumbnailText}
                        onChange={(e) =>
                          setPack((prev) =>
                            prev
                              ? { ...prev, thumbnailText: e.target.value }
                              : prev
                          )
                        }
                        aria-label="Kapak yazısı"
                        placeholder="Kapak yazısı (max 3 kelime)"
                        className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-1.5 font-mono text-xs font-bold uppercase text-emerald-300 focus:border-sky-400 focus:outline-none"
                      />

                      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-[#22314f] bg-[#070b14]">
                        {pack.thumbnailUrl ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={pack.thumbnailUrl}
                              alt="YouTube Kapak"
                              className="h-full w-full object-cover"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                            <span className="pointer-events-none absolute bottom-4 left-4 border-l-4 border-emerald-400 pl-3 text-xl font-black tracking-tight text-white uppercase drop-shadow-lg sm:text-2xl">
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

                      <div className="space-y-3 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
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
