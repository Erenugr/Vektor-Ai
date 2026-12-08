"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  DownloadSimple,
  FileText,
  FilmStrip,
  MusicNotes,
  Pause,
  Play,
  SpeakerHigh,
  SpeakerSlash,
  SpinnerGap,
} from "@phosphor-icons/react";
import type { VideoPackResponse } from "@/app/api/youtube/video-pack/route";
import { formatMmSs } from "@/lib/youtube/analyzers";
import {
  buildSrtFromScenes,
  buildVideoPackMarkdown,
  decodeDataUrlAudio,
  drawVideoFrame,
  exportVideoWithAudio,
  getVideoDimensions,
  loadHtmlImage,
  scheduleAmbientMusic,
  type MusicPresetId,
  type SubtitleThemeId,
  type TransitionStyleId,
} from "@/lib/youtube/video-renderer";
import { cn } from "@/lib/utils";

interface VideoPreviewPlayerProps {
  pack: VideoPackResponse;
  channelWatermark: string;
  subtitleTheme: SubtitleThemeId;
  transitionStyle: TransitionStyleId;
  musicPreset: MusicPresetId;
  customMusicUrl?: string | null;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/ç/g, "c")
      .replace(/ğ/g, "g")
      .replace(/ı/g, "i")
      .replace(/ö/g, "o")
      .replace(/ş/g, "s")
      .replace(/ü/g, "u")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 42) || "vektor-youtube-video"
  );
}

export function VideoPreviewPlayer({
  pack,
  channelWatermark,
  subtitleTheme,
  transitionStyle,
  musicPreset,
  customMusicUrl,
}: VideoPreviewPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef<Map<string, HTMLImageElement | null>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioStopsRef = useRef<Array<() => void>>([]);

  const [playing, setPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const elapsedRef = useRef(0);
  const [muted, setMuted] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    elapsedRef.current = elapsedSec;
  }, [elapsedSec]);

  const dims = useMemo(() => getVideoDimensions(pack.format), [pack.format]);
  const totalDurationSec = useMemo(
    () =>
      Math.max(
        1,
        pack.scenes.reduce((sum, s) => sum + s.durationSec, 0)
      ),
    [pack.scenes]
  );

  const stopPreviewAudio = useCallback(() => {
    audioStopsRef.current.forEach((fn) => fn());
    audioStopsRef.current = [];
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => null);
      audioCtxRef.current = null;
    }
  }, []);

  const renderAt = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      drawVideoFrame({
        ctx,
        width: dims.width,
        height: dims.height,
        scenes: pack.scenes,
        images: imagesRef.current,
        elapsedSec: timeSec,
        totalDurationSec,
        channelWatermark,
        subtitleTheme,
        transitionStyle,
      });
    },
    [
      dims.width,
      dims.height,
      pack.scenes,
      totalDurationSec,
      channelWatermark,
      subtitleTheme,
      transitionStyle,
    ]
  );

  // Preload scene images whenever scenes change
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      pack.scenes.map(async (s) => {
        const img = s.imageUrl ? await loadHtmlImage(s.imageUrl) : null;
        return [s.id, img] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const map = new Map<string, HTMLImageElement | null>();
      for (const [id, img] of pairs) map.set(id, img);
      imagesRef.current = map;
      renderAt(elapsedRef.current);
    });
    return () => {
      cancelled = true;
    };
  }, [pack.scenes, renderAt]);

  useEffect(() => {
    if (!playing) {
      renderAt(elapsedSec);
    }
  }, [playing, elapsedSec, renderAt]);

  // Synchronized live preview playback (Canvas + real AI Voiceover WAV + Ambient Music)
  useEffect(() => {
    if (!playing) {
      stopPreviewAudio();
      return;
    }

    let cancelled = false;
    const startOffset = elapsedSec >= totalDurationSec ? 0 : elapsedSec;
    const startedAt = performance.now() - startOffset * 1000;
    let rafId = 0;

    // Launch real Web Audio synced from startOffset when not muted
    if (!muted && typeof AudioContext !== "undefined") {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const hasVoice = pack.scenes.some((s) => Boolean(s.audioUrl));

      void (async () => {
        await ctx.resume().catch(() => null);
        if (cancelled) return;

        const nowAudio = ctx.currentTime + 0.03;
        const stops: Array<() => void> = [];
        let cursor = 0;

        for (const s of pack.scenes) {
          const sceneStart = cursor;
          const sceneEnd = cursor + s.durationSec;
          if (s.audioUrl && sceneEnd > startOffset) {
            const buf = await decodeDataUrlAudio(ctx, s.audioUrl);
            if (buf && !cancelled) {
              const src = ctx.createBufferSource();
              src.buffer = buf;
              src.connect(ctx.destination);
              const skipInBuf = Math.max(0, startOffset - sceneStart);
              const delay = Math.max(0, sceneStart - startOffset);
              if (skipInBuf < buf.duration) {
                src.start(nowAudio + delay, skipInBuf);
                stops.push(() => {
                  try {
                    src.stop();
                  } catch {
                    // Already stopped
                  }
                });
              }
            }
          }
          cursor = sceneEnd;
        }

        const remaining = Math.max(0.5, totalDurationSec - startOffset);
        if (customMusicUrl && !cancelled) {
          const mBuf = await decodeDataUrlAudio(ctx, customMusicUrl);
          if (mBuf && !cancelled) {
            const mSrc = ctx.createBufferSource();
            mSrc.buffer = mBuf;
            mSrc.loop = true;
            const g = ctx.createGain();
            g.gain.setValueAtTime(hasVoice ? 0.14 : 0.32, nowAudio);
            mSrc.connect(g);
            g.connect(ctx.destination);
            mSrc.start(nowAudio, startOffset % Math.max(1, mBuf.duration));
            mSrc.stop(nowAudio + remaining);
            stops.push(() => {
              try {
                mSrc.stop();
              } catch {
                // Already stopped
              }
            });
          }
        } else if (musicPreset !== "none" && !cancelled) {
          stops.push(
            ...scheduleAmbientMusic(
              ctx,
              ctx.destination,
              musicPreset,
              nowAudio,
              remaining,
              hasVoice
            )
          );
        }

        audioStopsRef.current = stops;
      })();
    }

    function tick(now: number) {
      const t = (now - startedAt) / 1000;
      if (t >= totalDurationSec) {
        setElapsedSec(totalDurationSec);
        renderAt(totalDurationSec);
        setPlaying(false);
        return;
      }
      setElapsedSec(t);
      renderAt(t);
      rafId = window.requestAnimationFrame(tick);
    }

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      stopPreviewAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, muted, musicPreset, customMusicUrl, totalDurationSec, pack.scenes]);

  async function handleExportVideo() {
    if (exporting) return;
    setPlaying(false);
    setExportError(null);
    setExportProgress(0);
    setExporting(true);

    try {
      const { blob, extension } = await exportVideoWithAudio({
        pack,
        options: {
          channelWatermark,
          subtitleTheme,
          transitionStyle,
          musicPreset,
          customMusicUrl,
        },
        onProgress: setExportProgress,
      });
      downloadBlob(blob, `${slugify(pack.title)}.${extension}`);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Video dışa aktarılamadı."
      );
    } finally {
      setExporting(false);
    }
  }

  function handleDownloadSrt() {
    const srt = buildSrtFromScenes(pack.scenes);
    downloadBlob(
      new Blob([srt], { type: "text/plain;charset=utf-8" }),
      `${slugify(pack.title)}.srt`
    );
  }

  function handleDownloadMarkdown() {
    const md = buildVideoPackMarkdown(pack);
    downloadBlob(
      new Blob([md], { type: "text/markdown;charset=utf-8" }),
      `${slugify(pack.title)}-paket.md`
    );
  }

  const readyImageCount = pack.scenes.filter((s) => Boolean(s.imageUrl)).length;
  const readyAudioCount = pack.scenes.filter((s) => Boolean(s.audioUrl)).length;

  return (
    <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FilmStrip size={17} className="text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-100">
            Canlı Sesli Video Önizleme &amp; Dışa Aktarım
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
          <span>
            {pack.format === "shorts" ? "720×1280 (9:16)" : "1280×720 (16:9)"}
          </span>
          <span>·</span>
          <span className="text-sky-300">
            {readyImageCount}/{pack.scenes.length} görsel
          </span>
          <span>·</span>
          <span className="text-emerald-300">
            {readyAudioCount}/{pack.scenes.length} AI ses
          </span>
        </div>
      </div>

      {/* Canvas Stage */}
      <div className="flex justify-center rounded-xl border border-[#1b2740] bg-[#060a12] p-3">
        <canvas
          ref={canvasRef}
          width={dims.width}
          height={dims.height}
          className={cn(
            "rounded-lg border border-[#22314f] bg-[#090d16] shadow-2xl",
            pack.format === "shorts"
              ? "h-[430px] w-auto max-w-full"
              : "aspect-video w-full max-w-[680px]"
          )}
        />
      </div>

      {/* Playback Controls */}
      <div className="mt-3 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => {
              if (elapsedSec >= totalDurationSec) setElapsedSec(0);
              setPlaying((p) => !p);
            }}
            aria-label={playing ? "Duraklat" : "Oynat"}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
          >
            {playing ? (
              <Pause size={17} weight="fill" aria-hidden="true" />
            ) : (
              <Play size={17} weight="fill" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => {
              setPlaying(false);
              setElapsedSec(0);
              renderAt(0);
            }}
            aria-label="Başa sar"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#22314f] bg-[#121c33] text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white disabled:opacity-50"
          >
            <ArrowCounterClockwise size={15} aria-hidden="true" />
          </button>

          <input
            type="range"
            min={0}
            max={totalDurationSec}
            step={0.1}
            value={elapsedSec}
            onChange={(e) => {
              setPlaying(false);
              const val = Number(e.target.value);
              setElapsedSec(val);
              renderAt(val);
            }}
            aria-label="Video zaman çizelgesi"
            className="h-1.5 flex-1 cursor-pointer accent-emerald-400"
          />

          <span className="shrink-0 font-mono text-xs text-slate-300">
            {formatMmSs(elapsedSec)} / {formatMmSs(totalDurationSec)}
          </span>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? "Sesi aç" : "Sesi kapat"}
            aria-label={muted ? "Sesi aç" : "Sesi kapat"}
            className={cn(
              "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors",
              !muted
                ? "border-sky-400/50 bg-sky-500/15 text-sky-300"
                : "border-[#22314f] bg-[#121c33] text-slate-400 hover:text-slate-200"
            )}
          >
            {muted ? (
              <SpeakerSlash size={16} aria-hidden="true" />
            ) : (
              <SpeakerHigh size={16} aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Export Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportVideo}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-65"
          >
            {exporting ? (
              <>
                <SpinnerGap
                  size={15}
                  className="animate-spin"
                  aria-hidden="true"
                />
                <span>Sesli Video İşleniyor... %{exportProgress}</span>
              </>
            ) : (
              <>
                <DownloadSimple size={15} weight="bold" aria-hidden="true" />
                <span>
                  {readyAudioCount > 0 || musicPreset !== "none"
                    ? "Sesli Videoyu İndir (.mp4 / .webm)"
                    : "Videoyu İndir (.mp4 / .webm)"}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadSrt}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#22314f] bg-[#121c33] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white"
          >
            <FileText size={14} className="text-sky-400" aria-hidden="true" />
            <span>Altyazı (.srt)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#22314f] bg-[#121c33] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white"
          >
            <DownloadSimple
              size={14}
              className="text-violet-400"
              aria-hidden="true"
            />
            <span>Tüm Paket (.md)</span>
          </button>

          {(musicPreset !== "none" || customMusicUrl) && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300">
              <MusicNotes size={12} aria-hidden="true" />
              <span>{customMusicUrl ? "Özel Müzik" : `Müzik: ${musicPreset}`}</span>
            </span>
          )}
        </div>

        {exportError && (
          <p role="alert" className="text-xs text-red-300">
            {exportError}
          </p>
        )}
      </div>
    </div>
  );
}
