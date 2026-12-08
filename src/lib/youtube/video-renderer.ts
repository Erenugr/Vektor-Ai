import type {
  VideoPackResponse,
  VideoScene,
} from "@/app/api/youtube/video-pack/route";

export type SubtitleThemeId =
  | "vektor"
  | "viral-yellow"
  | "cinematic"
  | "clean";

export type TransitionStyleId = "crossfade" | "zoom" | "slide" | "cut";

export type MusicPresetId = "none" | "cinematic" | "lofi" | "tech";

export interface VideoRenderOptions {
  subtitleTheme: SubtitleThemeId;
  transitionStyle: TransitionStyleId;
  musicPreset: MusicPresetId;
  channelWatermark: string;
  customMusicUrl?: string | null;
}

export const SUBTITLE_THEMES: Array<{
  id: SubtitleThemeId;
  label: string;
  accent: string;
}> = [
  { id: "vektor", label: "Vektor Neon", accent: "#22c55e" },
  { id: "viral-yellow", label: "Viral Sarı", accent: "#facc15" },
  { id: "cinematic", label: "Sinematik Altın", accent: "#f59e0b" },
  { id: "clean", label: "Temiz Buz", accent: "#38bdf8" },
];

export const TRANSITION_STYLES: Array<{
  id: TransitionStyleId;
  label: string;
}> = [
  { id: "crossfade", label: "Crossfade" },
  { id: "zoom", label: "Dinamik Zoom" },
  { id: "slide", label: "Sola Kaydır" },
  { id: "cut", label: "Keskin Kesme" },
];

export const MUSIC_PRESETS: Array<{
  id: MusicPresetId;
  label: string;
  desc: string;
}> = [
  { id: "none", label: "Sessiz", desc: "Yalnızca seslendirme" },
  { id: "cinematic", label: "Sinematik Pad", desc: "Derin belgesel atmosferi" },
  { id: "lofi", label: "Lo-Fi Sakin", desc: "Akıcı sıcak akorlar" },
  { id: "tech", label: "Teknoloji Nabız", desc: "Modern ritmik arka plan" },
];

export interface VideoDimensions {
  width: number;
  height: number;
}

export function getVideoDimensions(
  format: "shorts" | "landscape"
): VideoDimensions {
  return format === "shorts"
    ? { width: 720, height: 1280 }
    : { width: 1280, height: 720 };
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapWordsIntoLines(
  ctx: CanvasRenderingContext2D,
  words: string[],
  maxWidth: number,
  maxLines = 4
): Array<{ words: string[]; startWordIdx: number }> {
  if (words.length === 0) return [];
  const lines: Array<{ words: string[]; startWordIdx: number }> = [];
  let lineWords: string[] = [words[0]];
  let startIdx = 0;

  for (let i = 1; i < words.length; i++) {
    const candidate = [...lineWords, words[i]].join(" ");
    if (ctx.measureText(candidate).width <= maxWidth) {
      lineWords.push(words[i]);
    } else {
      lines.push({ words: lineWords, startWordIdx: startIdx });
      if (lines.length >= maxLines - 1) {
        lines.push({ words: words.slice(i), startWordIdx: i });
        return lines;
      }
      lineWords = [words[i]];
      startIdx = i;
    }
  }
  lines.push({ words: lineWords, startWordIdx: startIdx });
  return lines.slice(0, maxLines);
}

const FALLBACK_PALETTES: Array<[string, string, string]> = [
  ["#0b1224", "#102840", "#0c3a32"],
  ["#120e24", "#1f1d45", "#0e3148"],
  ["#0a1724", "#123446", "#1d2747"],
  ["#131126", "#291a3f", "#0f2e3b"],
  ["#0b1620", "#0f3835", "#1c2848"],
];

export function resolveSceneAtTime(
  scenes: VideoScene[],
  elapsedSec: number
): {
  scene: VideoScene;
  prevScene: VideoScene | null;
  sceneIndex: number;
  localSec: number;
  progress: number;
} {
  let acc = 0;
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    if (elapsedSec < acc + s.durationSec || i === scenes.length - 1) {
      const localSec = Math.max(0, Math.min(s.durationSec, elapsedSec - acc));
      return {
        scene: s,
        prevScene: i > 0 ? scenes[i - 1] : null,
        sceneIndex: i,
        localSec,
        progress: s.durationSec > 0 ? localSec / s.durationSec : 0,
      };
    }
    acc += s.durationSec;
  }
  return {
    scene: scenes[0],
    prevScene: null,
    sceneIndex: 0,
    localSec: 0,
    progress: 0,
  };
}

function drawSceneBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  img: HTMLImageElement | null,
  sceneIndex: number,
  progress: number,
  extraScale = 1,
  offsetX = 0
) {
  ctx.save();
  ctx.translate(offsetX, 0);

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const zoomIn = sceneIndex % 2 === 0;
    const baseScale = zoomIn
      ? 1.03 + progress * 0.09
      : 1.12 - progress * 0.09;
    const scaleFactor = baseScale * extraScale;
    const driftX =
      (sceneIndex % 2 === 0 ? 1 : -1) * (progress - 0.5) * width * 0.04;
    const driftY = (progress - 0.5) * height * 0.025;

    const imgRatio = img.naturalWidth / img.naturalHeight;
    const canvasRatio = width / height;

    let drawW = width;
    let drawH = height;
    if (imgRatio > canvasRatio) {
      drawH = height * scaleFactor;
      drawW = drawH * imgRatio;
    } else {
      drawW = width * scaleFactor;
      drawH = drawW / imgRatio;
    }

    const dx = (width - drawW) / 2 + driftX;
    const dy = (height - drawH) / 2 + driftY;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  } else {
    const pal = FALLBACK_PALETTES[sceneIndex % FALLBACK_PALETTES.length];
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, pal[0]);
    grad.addColorStop(0.55, pal[1]);
    grad.addColorStop(1, pal[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const cx = width * (0.28 + progress * 0.44);
    const cy = height * 0.36;
    const orb = ctx.createRadialGradient(cx, cy, 10, cx, cy, width * 0.56);
    orb.addColorStop(0, "rgba(56, 189, 248, 0.24)");
    orb.addColorStop(0.5, "rgba(34, 197, 94, 0.14)");
    orb.addColorStop(1, "rgba(9, 13, 22, 0)");
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

export function drawVideoFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  scenes: VideoScene[];
  images: Map<string, HTMLImageElement | null>;
  elapsedSec: number;
  totalDurationSec: number;
  channelWatermark: string;
  subtitleTheme?: SubtitleThemeId;
  transitionStyle?: TransitionStyleId;
}) {
  const {
    ctx,
    width,
    height,
    scenes,
    images,
    elapsedSec,
    totalDurationSec,
    channelWatermark,
    subtitleTheme = "vektor",
    transitionStyle = "crossfade",
  } = params;

  if (scenes.length === 0) return;

  const isPortrait = height > width;
  const { scene, prevScene, sceneIndex, localSec, progress } =
    resolveSceneAtTime(scenes, elapsedSec);

  const curImg = images.get(scene.id) ?? null;
  const prevImg = prevScene ? (images.get(prevScene.id) ?? null) : null;

  const transDur = 0.42;
  const inTrans = prevScene !== null && localSec < transDur && transitionStyle !== "cut";
  const transP = inTrans ? Math.min(1, localSec / transDur) : 1;
  // Smooth ease-out cubic
  const eased = 1 - Math.pow(1 - transP, 3);

  ctx.clearRect(0, 0, width, height);

  if (inTrans && transitionStyle === "crossfade") {
    drawSceneBackdrop(ctx, width, height, prevImg, sceneIndex - 1, 1);
    ctx.save();
    ctx.globalAlpha = eased;
    drawSceneBackdrop(ctx, width, height, curImg, sceneIndex, progress);
    ctx.restore();
  } else if (inTrans && transitionStyle === "slide") {
    drawSceneBackdrop(
      ctx,
      width,
      height,
      prevImg,
      sceneIndex - 1,
      1,
      1,
      -width * eased
    );
    drawSceneBackdrop(
      ctx,
      width,
      height,
      curImg,
      sceneIndex,
      progress,
      1,
      width * (1 - eased)
    );
  } else if (inTrans && transitionStyle === "zoom") {
    const punchScale = 1 + (1 - eased) * 0.16;
    drawSceneBackdrop(ctx, width, height, curImg, sceneIndex, progress, punchScale);
  } else {
    drawSceneBackdrop(ctx, width, height, curImg, sceneIndex, progress);
  }

  // Top & bottom scrim gradients
  const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.22);
  topScrim.addColorStop(0, "rgba(6, 10, 18, 0.78)");
  topScrim.addColorStop(1, "rgba(6, 10, 18, 0)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, height * 0.22);

  const botScrim = ctx.createLinearGradient(0, height * 0.44, 0, height);
  botScrim.addColorStop(0, "rgba(6, 10, 18, 0)");
  botScrim.addColorStop(0.45, "rgba(6, 10, 18, 0.74)");
  botScrim.addColorStop(1, "rgba(6, 10, 18, 0.94)");
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, height * 0.44, width, height * 0.56);

  // Theme colors
  const themePalette = {
    vektor: {
      accent: "#22c55e",
      barStart: "#38bdf8",
      barEnd: "#22c55e",
      cardBg: "rgba(9, 13, 22, 0.78)",
      cardBorder: "rgba(34, 197, 94, 0.36)",
      headline: "#f8fafc",
      activeWord: "#4ade80",
      sub: "#cbd5e1",
    },
    "viral-yellow": {
      accent: "#facc15",
      barStart: "#f59e0b",
      barEnd: "#facc15",
      cardBg: "rgba(6, 8, 14, 0.82)",
      cardBorder: "rgba(250, 204, 21, 0.55)",
      headline: "#fef08a",
      activeWord: "#facc15",
      sub: "#f8fafc",
    },
    cinematic: {
      accent: "#f59e0b",
      barStart: "#fbbf24",
      barEnd: "#f97316",
      cardBg: "rgba(10, 10, 12, 0.84)",
      cardBorder: "rgba(245, 158, 11, 0.32)",
      headline: "#fffbeb",
      activeWord: "#fbbf24",
      sub: "#d6d3d1",
    },
    clean: {
      accent: "#38bdf8",
      barStart: "#38bdf8",
      barEnd: "#818cf8",
      cardBg: "rgba(12, 18, 32, 0.80)",
      cardBorder: "rgba(56, 189, 248, 0.42)",
      headline: "#ffffff",
      activeWord: "#38bdf8",
      sub: "#e2e8f0",
    },
  }[subtitleTheme];

  // Top progress bar
  const padX = isPortrait ? 36 : 48;
  const barY = isPortrait ? 24 : 20;
  const barW = width - padX * 2;
  const overallProgress =
    totalDurationSec > 0 ? Math.min(1, elapsedSec / totalDurationSec) : 0;

  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  drawRoundedRect(ctx, padX, barY, barW, 6, 3);
  ctx.fill();

  const barGrad = ctx.createLinearGradient(padX, 0, padX + barW, 0);
  barGrad.addColorStop(0, themePalette.barStart);
  barGrad.addColorStop(1, themePalette.barEnd);
  ctx.fillStyle = barGrad;
  drawRoundedRect(ctx, padX, barY, Math.max(8, barW * overallProgress), 6, 3);
  ctx.fill();

  // Scene beat pill + watermark
  const pillY = barY + 22;
  const beatLabel = `${scene.index}/${scenes.length} · ${scene.beat.toUpperCase()}`;
  ctx.font = `600 ${isPortrait ? 18 : 16}px "IBM Plex Sans", system-ui, sans-serif`;
  const beatTextW = ctx.measureText(beatLabel).width;

  ctx.fillStyle = "rgba(11, 18, 34, 0.78)";
  ctx.strokeStyle = themePalette.cardBorder;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, padX, pillY, beatTextW + 26, 34, 17);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = themePalette.accent;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(beatLabel, padX + 13, pillY + 17);

  if (channelWatermark.trim()) {
    ctx.font = `600 ${isPortrait ? 18 : 16}px "IBM Plex Sans", system-ui, sans-serif`;
    ctx.fillStyle = "rgba(248, 250, 252, 0.78)";
    ctx.textAlign = "right";
    ctx.fillText(channelWatermark.trim(), width - padX, pillY + 17);
  }

  // Kinetic headline + Karaoke word-highlighted narration
  const maxTextW = width - padX * 2 - 32;
  const headlineSize = isPortrait ? 44 : 42;
  const subSize = isPortrait ? 26 : 24;

  const headlineWords = scene.onScreenText.trim().split(/\s+/).filter(Boolean);
  const subWords = scene.narration.trim().split(/\s+/).filter(Boolean);

  ctx.font = `800 ${headlineSize}px "IBM Plex Sans", system-ui, sans-serif`;
  const headlineLines = wrapWordsIntoLines(ctx, headlineWords, maxTextW, 3);

  ctx.font = `600 ${subSize}px "IBM Plex Sans", system-ui, sans-serif`;
  const subLines = wrapWordsIntoLines(ctx, subWords, maxTextW, 3);

  const headlineLineH = headlineSize * 1.18;
  const subLineH = subSize * 1.38;
  const cardPadY = isPortrait ? 26 : 22;
  const gapBetween = 16;
  const totalCardH =
    cardPadY * 2 +
    headlineLines.length * headlineLineH +
    (subLines.length > 0 ? gapBetween + subLines.length * subLineH : 0);

  const cardY = height - totalCardH - (isPortrait ? 76 : 40);
  const cardX = padX;
  const cardW = width - padX * 2;
  const slideOffset = localSec < 0.28 ? (1 - localSec / 0.28) * 16 : 0;

  ctx.save();
  ctx.translate(0, slideOffset);

  ctx.fillStyle = themePalette.cardBg;
  ctx.strokeStyle = themePalette.cardBorder;
  ctx.lineWidth = 1.6;
  drawRoundedRect(ctx, cardX, cardY, cardW, totalCardH, 22);
  ctx.fill();
  ctx.stroke();

  let textY = cardY + cardPadY;
  ctx.textBaseline = "top";
  ctx.textAlign = "center";

  // Draw bold kinetic headline
  ctx.font = `800 ${headlineSize}px "IBM Plex Sans", system-ui, sans-serif`;
  for (const line of headlineLines) {
    const str = line.words.join(" ");
    if (subtitleTheme === "viral-yellow") {
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(0,0,0,0.9)";
      ctx.strokeText(str, width / 2, textY);
    }
    ctx.fillStyle = themePalette.headline;
    ctx.fillText(str, width / 2, textY);
    textY += headlineLineH;
  }

  // Draw karaoke word-highlighted narration subtitle
  if (subLines.length > 0) {
    textY += gapBetween;
    ctx.font = `600 ${subSize}px "IBM Plex Sans", system-ui, sans-serif`;
    ctx.textAlign = "left";

    const activeWordIdx = Math.min(
      subWords.length - 1,
      Math.floor(progress * subWords.length)
    );
    const spaceW = ctx.measureText(" ").width;

    for (const line of subLines) {
      const widths = line.words.map((w) => ctx.measureText(w).width);
      const totalLineW =
        widths.reduce((a, b) => a + b, 0) +
        Math.max(0, line.words.length - 1) * spaceW;
      let cursorX = (width - totalLineW) / 2;

      line.words.forEach((word, idx) => {
        const globalWordIdx = line.startWordIdx + idx;
        const isCurrent = globalWordIdx === activeWordIdx;
        const isSpoken = globalWordIdx < activeWordIdx;

        if (isCurrent) {
          ctx.fillStyle = themePalette.activeWord;
        } else if (isSpoken) {
          ctx.fillStyle = "#f8fafc";
        } else {
          ctx.fillStyle = themePalette.sub;
        }

        ctx.fillText(word, cursorX, textY);
        cursorX += widths[idx] + spaceW;
      });

      textY += subLineH;
    }
  }

  ctx.restore();
}

// ============================================================================
// Procedural Royalty-Free Background Music Synth (Web Audio API)
// ============================================================================

export function scheduleAmbientMusic(
  audioCtx: AudioContext,
  destination: AudioNode,
  preset: MusicPresetId,
  startAt: number,
  durationSec: number,
  hasVoiceover: boolean
): Array<() => void> {
  if (preset === "none" || durationSec <= 0) return [];

  const stops: Array<() => void> = [];
  const masterGain = audioCtx.createGain();
  const targetVol = hasVoiceover ? 0.055 : 0.14;
  masterGain.gain.setValueAtTime(0.001, startAt);
  masterGain.gain.linearRampToValueAtTime(targetVol, startAt + 1.2);
  masterGain.gain.setValueAtTime(
    targetVol,
    Math.max(startAt + 1.2, startAt + durationSec - 1.5)
  );
  masterGain.gain.linearRampToValueAtTime(0.001, startAt + durationSec);

  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(
    preset === "cinematic" ? 520 : preset === "lofi" ? 900 : 1200,
    startAt
  );

  filter.connect(masterGain);
  masterGain.connect(destination);

  const chords: Record<Exclude<MusicPresetId, "none">, number[][]> = {
    cinematic: [
      [110.0, 164.81, 220.0, 261.63], // Am
      [87.31, 130.81, 174.61, 220.0], // F
      [98.0, 146.83, 196.0, 246.94], // G
      [82.41, 123.47, 164.81, 196.0], // Em
    ],
    lofi: [
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
      [110.0, 130.81, 164.81, 196.0], // Am7
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [123.47, 146.83, 196.0, 220.0], // G6
    ],
    tech: [
      [130.81, 196.0, 261.63, 311.13], // Cm
      [116.54, 174.61, 233.08, 293.66], // Bb
      [103.83, 155.56, 207.65, 261.63], // Ab
      [98.0, 146.83, 196.0, 246.94], // G
    ],
  };

  const seq = chords[preset];
  const barDur = preset === "tech" ? 2.5 : 4.0;
  const barCount = Math.ceil(durationSec / barDur);

  for (let bar = 0; bar < barCount; bar++) {
    const chord = seq[bar % seq.length];
    const t0 = startAt + bar * barDur;
    const t1 = Math.min(startAt + durationSec, t0 + barDur);
    if (t0 >= startAt + durationSec) break;

    for (const freq of chord) {
      const osc = audioCtx.createOscillator();
      const noteGain = audioCtx.createGain();
      osc.type = preset === "tech" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t0);

      noteGain.gain.setValueAtTime(0.001, t0);
      noteGain.gain.linearRampToValueAtTime(0.22, t0 + 0.35);
      noteGain.gain.setValueAtTime(0.2, Math.max(t0 + 0.35, t1 - 0.35));
      noteGain.gain.linearRampToValueAtTime(0.001, t1);

      osc.connect(noteGain);
      noteGain.connect(filter);
      osc.start(t0);
      osc.stop(t1 + 0.05);

      stops.push(() => {
        try {
          osc.stop();
        } catch {
          // Already stopped
        }
      });
    }
  }

  return stops;
}

export async function decodeDataUrlAudio(
  audioCtx: AudioContext,
  dataUrl: string
): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(dataUrl);
    const arr = await res.arrayBuffer();
    return await audioCtx.decodeAudioData(arr);
  } catch {
    return null;
  }
}

export async function exportVideoWithAudio(params: {
  pack: VideoPackResponse;
  options: VideoRenderOptions;
  onProgress: (pct: number) => void;
}): Promise<{ blob: Blob; extension: "mp4" | "webm"; mimeType: string }> {
  const { pack, options, onProgress } = params;
  const { width, height } = getVideoDimensions(pack.format);

  if (typeof MediaRecorder === "undefined") {
    throw new Error(
      "Tarayıcın MediaRecorder desteklemiyor. Güncel Chrome veya Edge kullanabilirsin."
    );
  }

  // 1. Preload all scene images
  const images = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    pack.scenes.map(async (s) => {
      images.set(s.id, s.imageUrl ? await loadHtmlImage(s.imageUrl) : null);
    })
  );

  // 2. Prepare Web Audio graph (scene AI voiceovers + optional music)
  const hasVoiceover = pack.scenes.some((s) => Boolean(s.audioUrl));
  const needsAudio =
    hasVoiceover ||
    options.musicPreset !== "none" ||
    Boolean(options.customMusicUrl);

  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  const decodedScenes = new Map<string, AudioBuffer | null>();
  let customMusicBuf: AudioBuffer | null = null;

  if (needsAudio && typeof AudioContext !== "undefined") {
    audioCtx = new AudioContext();
    await audioCtx.resume().catch(() => null);
    audioDest = audioCtx.createMediaStreamDestination();

    await Promise.all(
      pack.scenes.map(async (s) => {
        if (s.audioUrl && audioCtx) {
          decodedScenes.set(s.id, await decodeDataUrlAudio(audioCtx, s.audioUrl));
        }
      })
    );

    if (options.customMusicUrl) {
      customMusicBuf = await decodeDataUrlAudio(
        audioCtx,
        options.customMusicUrl
      );
    }
  }

  // 3. Setup offscreen canvas + merged AV stream
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D bağlamı oluşturulamadı.");
  }

  const canvasStream = canvas.captureStream(30);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  if (audioDest) {
    tracks.push(...audioDest.stream.getAudioTracks());
  }
  const combinedStream = new MediaStream(tracks);

  // Prefer MP4 (when natively supported in Chrome/Edge) else high-quality WebM VP9+Opus
  const candidates: Array<{ mime: string; ext: "mp4" | "webm" }> = needsAudio
    ? [
        { mime: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
        { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
        { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
        { mime: "video/webm", ext: "webm" },
      ]
    : [
        { mime: "video/mp4;codecs=avc1", ext: "mp4" },
        { mime: "video/webm;codecs=vp9", ext: "webm" },
        { mime: "video/webm;codecs=vp8", ext: "webm" },
        { mime: "video/webm", ext: "webm" },
      ];

  const chosen =
    candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) ?? {
      mime: "video/webm",
      ext: "webm" as const,
    };

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: chosen.mime,
    videoBitsPerSecond: 5_000_000,
    audioBitsPerSecond: needsAudio ? 160_000 : undefined,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const totalSec = Math.max(
    1,
    pack.scenes.reduce((sum, s) => sum + s.durationSec, 0)
  );

  const donePromise = new Promise<{
    blob: Blob;
    extension: "mp4" | "webm";
    mimeType: string;
  }>((resolve, reject) => {
    recorder.onstop = () => {
      resolve({
        blob: new Blob(chunks, { type: chosen.mime }),
        extension: chosen.ext,
        mimeType: chosen.mime,
      });
    };
    recorder.onerror = () =>
      reject(new Error("Video kaydı sırasında hata oluştu."));
  });

  // Schedule synchronized audio playback into MediaStreamDestination
  const stopAudioFns: Array<() => void> = [];
  if (audioCtx && audioDest) {
    const t0 = audioCtx.currentTime + 0.05;
    let offset = 0;

    for (const s of pack.scenes) {
      const buf = decodedScenes.get(s.id);
      if (buf) {
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(1.0, t0 + offset);
        src.connect(gain);
        gain.connect(audioDest);
        src.start(t0 + offset);
        stopAudioFns.push(() => {
          try {
            src.stop();
          } catch {
            // Already stopped
          }
        });
      }
      offset += s.durationSec;
    }

    if (customMusicBuf) {
      const mSrc = audioCtx.createBufferSource();
      mSrc.buffer = customMusicBuf;
      mSrc.loop = true;
      const mGain = audioCtx.createGain();
      mGain.gain.setValueAtTime(hasVoiceover ? 0.14 : 0.35, t0);
      mSrc.connect(mGain);
      mGain.connect(audioDest);
      mSrc.start(t0);
      mSrc.stop(t0 + totalSec);
      stopAudioFns.push(() => {
        try {
          mSrc.stop();
        } catch {
          // Already stopped
        }
      });
    } else if (options.musicPreset !== "none") {
      stopAudioFns.push(
        ...scheduleAmbientMusic(
          audioCtx,
          audioDest,
          options.musicPreset,
          t0,
          totalSec,
          hasVoiceover
        )
      );
    }
  }

  recorder.start(250);
  const startedAt = performance.now();

  await new Promise<void>((resolve) => {
    function step(now: number) {
      const elapsedSec = (now - startedAt) / 1000;
      drawVideoFrame({
        ctx: ctx!,
        width,
        height,
        scenes: pack.scenes,
        images,
        elapsedSec: Math.min(elapsedSec, totalSec),
        totalDurationSec: totalSec,
        channelWatermark: options.channelWatermark,
        subtitleTheme: options.subtitleTheme,
        transitionStyle: options.transitionStyle,
      });

      onProgress(Math.min(99, Math.round((elapsedSec / totalSec) * 100)));

      if (elapsedSec < totalSec) {
        window.requestAnimationFrame(step);
      } else {
        onProgress(100);
        resolve();
      }
    }
    window.requestAnimationFrame(step);
  });

  recorder.stop();
  stopAudioFns.forEach((fn) => fn());
  combinedStream.getTracks().forEach((t) => t.stop());
  if (audioCtx) {
    await audioCtx.close().catch(() => null);
  }

  return donePromise;
}

// ============================================================================
// Baked-In 1280×720 High-CTR Thumbnail PNG Renderer
// ============================================================================

export async function renderThumbnailWithTextPng(
  bgImageUrl: string,
  headlineText: string,
  accentColor = "#22c55e"
): Promise<Blob> {
  const width = 1280;
  const height = 720;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas oluşturulamadı.");

  const img = await loadHtmlImage(bgImageUrl);
  drawSceneBackdrop(ctx, width, height, img, 0, 0.5, 1.02, 0);

  // Dramatic dark gradient for readability
  const scrim = ctx.createLinearGradient(0, height * 0.25, 0, height);
  scrim.addColorStop(0, "rgba(0, 0, 0, 0.05)");
  scrim.addColorStop(0.65, "rgba(0, 0, 0, 0.62)");
  scrim.addColorStop(1, "rgba(0, 0, 0, 0.90)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Accent bar
  ctx.fillStyle = accentColor;
  drawRoundedRect(ctx, 64, height - 210, 12, 138, 6);
  ctx.fill();

  // Giant bold thumbnail text
  const upper = headlineText.trim().toUpperCase();
  ctx.font = `900 104px "IBM Plex Sans", system-ui, sans-serif`;
  ctx.textBaseline = "bottom";
  ctx.textAlign = "left";
  ctx.lineWidth = 14;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.92)";
  ctx.strokeText(upper, 98, height - 76, width - 160);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(upper, 98, height - 76, width - 160);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("PNG oluşturulamadı."))),
      "image/png"
    );
  });
}

function formatSrtTime(sec: number): string {
  const totalMs = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function buildSrtFromScenes(scenes: VideoScene[]): string {
  let cursor = 0;
  return scenes
    .map((scene, idx) => {
      const start = formatSrtTime(cursor);
      cursor += scene.durationSec;
      const end = formatSrtTime(cursor);
      return `${idx + 1}\n${start} --> ${end}\n${scene.narration}\n`;
    })
    .join("\n");
}

export function buildVideoPackMarkdown(pack: VideoPackResponse): string {
  const lines: string[] = [
    `# ${pack.title}`,
    "",
    `- **Format:** ${pack.format === "shorts" ? "YouTube Shorts (9:16)" : "YouTube Yatay (16:9)"}`,
    `- **Toplam Süre:** ~${pack.scenes.reduce((a, s) => a + s.durationSec, 0)} sn`,
    `- **Kapak Yazısı:** ${pack.thumbnailText}`,
    `- **Başlık/Kapak Skoru:** ${pack.titleLint.score}/100`,
    "",
    "## En Güçlü 5 Kanca (Hookscore)",
    "",
    ...pack.hooks.map(
      (h, i) =>
        `${i + 1}. **[${h.verdict}/100 · ${h.formulaName}]** ${h.hook}`
    ),
    "",
    "## Sahne Sahne Senaryo",
    "",
    ...pack.scenes.flatMap((s) => [
      `### Sahne ${s.index} — ${s.beat} (${s.durationSec} sn)`,
      `- **Ekran Yazısı:** ${s.onScreenText}`,
      `- **Seslendirme:** ${s.narration}`,
      `- **Görsel Prompt (Vektor Vision):** \`${s.visualPrompt}\``,
      "",
    ]),
    "## Bölümler (Chapters)",
    "",
    ...pack.chapters.map((c) => `${c.label} ${c.title}`),
    "",
    "## SEO Açıklama & Etiketler",
    "",
    pack.seo.description,
    "",
    `**Hedef Aramalar:** ${pack.seo.targetQueries.join(" · ")}`,
    `**Etiketler:** ${pack.seo.tags.join(", ")}`,
  ];

  return lines.join("\n");
}
