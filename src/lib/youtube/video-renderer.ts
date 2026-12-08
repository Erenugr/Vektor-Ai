import type { VideoPackResponse, VideoScene } from "@/app/api/youtube/video-pack/route";

export interface VideoDimensions {
  width: number;
  height: number;
}

export function getVideoDimensions(format: "shorts" | "landscape"): VideoDimensions {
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

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i + 1).join(" ");
        current = rest ? `${current} ${rest}` : current;
        break;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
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
): { scene: VideoScene; sceneIndex: number; localSec: number; progress: number } {
  let acc = 0;
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    if (elapsedSec < acc + s.durationSec || i === scenes.length - 1) {
      const localSec = Math.max(0, Math.min(s.durationSec, elapsedSec - acc));
      return {
        scene: s,
        sceneIndex: i,
        localSec,
        progress: s.durationSec > 0 ? localSec / s.durationSec : 0,
      };
    }
    acc += s.durationSec;
  }
  return { scene: scenes[0], sceneIndex: 0, localSec: 0, progress: 0 };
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
  } = params;

  if (scenes.length === 0) return;

  const isPortrait = height > width;
  const { scene, sceneIndex, localSec, progress } = resolveSceneAtTime(
    scenes,
    elapsedSec
  );

  // 1. Background image (Ken Burns motion) or animated OLED studio gradient
  const img = images.get(scene.id) ?? null;

  ctx.save();
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const zoomIn = sceneIndex % 2 === 0;
    const scaleFactor = zoomIn
      ? 1.03 + progress * 0.09
      : 1.12 - progress * 0.09;
    const driftX = (sceneIndex % 2 === 0 ? 1 : -1) * (progress - 0.5) * width * 0.04;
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

    // Animated ambient glow orb
    const cx = width * (0.3 + progress * 0.4);
    const cy = height * 0.38;
    const orb = ctx.createRadialGradient(cx, cy, 10, cx, cy, width * 0.55);
    orb.addColorStop(0, "rgba(56, 189, 248, 0.24)");
    orb.addColorStop(0.5, "rgba(34, 197, 94, 0.12)");
    orb.addColorStop(1, "rgba(9, 13, 22, 0)");
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();

  // 2. Smooth fade-in on scene entry
  if (localSec < 0.35) {
    const fadeAlpha = (1 - localSec / 0.35) * 0.45;
    ctx.fillStyle = `rgba(9, 13, 22, ${fadeAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 3. Cinematic top & bottom scrim gradients for crisp typography contrast
  const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.22);
  topScrim.addColorStop(0, "rgba(6, 10, 18, 0.78)");
  topScrim.addColorStop(1, "rgba(6, 10, 18, 0)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, height * 0.22);

  const botScrim = ctx.createLinearGradient(0, height * 0.48, 0, height);
  botScrim.addColorStop(0, "rgba(6, 10, 18, 0)");
  botScrim.addColorStop(0.45, "rgba(6, 10, 18, 0.72)");
  botScrim.addColorStop(1, "rgba(6, 10, 18, 0.94)");
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, height * 0.48, width, height * 0.52);

  // 4. Top progress bar
  const padX = isPortrait ? 36 : 48;
  const barY = isPortrait ? 24 : 20;
  const barW = width - padX * 2;
  const overallProgress =
    totalDurationSec > 0 ? Math.min(1, elapsedSec / totalDurationSec) : 0;

  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  drawRoundedRect(ctx, padX, barY, barW, 6, 3);
  ctx.fill();

  const barGrad = ctx.createLinearGradient(padX, 0, padX + barW, 0);
  barGrad.addColorStop(0, "#38bdf8");
  barGrad.addColorStop(1, "#22c55e");
  ctx.fillStyle = barGrad;
  drawRoundedRect(ctx, padX, barY, Math.max(8, barW * overallProgress), 6, 3);
  ctx.fill();

  // 5. Scene beat pill + watermark
  const pillY = barY + 22;
  const beatLabel = `${scene.index}/${scenes.length} · ${scene.beat.toUpperCase()}`;
  ctx.font = `600 ${isPortrait ? 18 : 16}px "IBM Plex Sans", system-ui, sans-serif`;
  const beatTextW = ctx.measureText(beatLabel).width;

  ctx.fillStyle = "rgba(11, 18, 34, 0.78)";
  ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, padX, pillY, beatTextW + 26, 34, 17);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#7dd3fc";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(beatLabel, padX + 13, pillY + 17);

  if (channelWatermark.trim()) {
    ctx.font = `600 ${isPortrait ? 18 : 16}px "IBM Plex Sans", system-ui, sans-serif`;
    ctx.fillStyle = "rgba(248, 250, 252, 0.72)";
    ctx.textAlign = "right";
    ctx.fillText(channelWatermark.trim(), width - padX, pillY + 17);
  }

  // 6. Kinetic headline (onScreenText) + spoken narration caption
  const maxTextW = width - padX * 2 - 28;
  const headlineSize = isPortrait ? 44 : 42;
  const subSize = isPortrait ? 25 : 23;

  ctx.font = `700 ${headlineSize}px "IBM Plex Sans", system-ui, sans-serif`;
  const headlineLines = wrapLines(ctx, scene.onScreenText, maxTextW, 3);

  ctx.font = `500 ${subSize}px "IBM Plex Sans", system-ui, sans-serif`;
  const subLines = wrapLines(ctx, scene.narration, maxTextW, 3);

  const headlineLineH = headlineSize * 1.2;
  const subLineH = subSize * 1.38;
  const cardPadY = isPortrait ? 26 : 22;
  const gapBetween = 16;
  const totalCardH =
    cardPadY * 2 +
    headlineLines.length * headlineLineH +
    (subLines.length > 0 ? gapBetween + subLines.length * subLineH : 0);

  const cardY = height - totalCardH - (isPortrait ? 78 : 42);
  const cardX = padX;
  const cardW = width - padX * 2;

  // Slide-up subtle entrance on scene start
  const slideOffset = localSec < 0.3 ? (1 - localSec / 0.3) * 18 : 0;

  ctx.save();
  ctx.translate(0, slideOffset);

  ctx.fillStyle = "rgba(9, 13, 22, 0.76)";
  ctx.strokeStyle = "rgba(34, 197, 94, 0.32)";
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, cardX, cardY, cardW, totalCardH, 22);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  let textY = cardY + cardPadY;
  ctx.font = `700 ${headlineSize}px "IBM Plex Sans", system-ui, sans-serif`;
  ctx.fillStyle = "#f8fafc";
  for (const line of headlineLines) {
    ctx.fillText(line, width / 2, textY);
    textY += headlineLineH;
  }

  if (subLines.length > 0) {
    textY += gapBetween;
    ctx.font = `500 ${subSize}px "IBM Plex Sans", system-ui, sans-serif`;
    ctx.fillStyle = "#cbd5e1";
    for (const line of subLines) {
      ctx.fillText(line, width / 2, textY);
      textY += subLineH;
    }
  }

  ctx.restore();
}

export async function exportVideoPackToWebM(params: {
  pack: VideoPackResponse;
  channelWatermark: string;
  onProgress: (pct: number) => void;
}): Promise<Blob> {
  const { pack, channelWatermark, onProgress } = params;
  const { width, height } = getVideoDimensions(pack.format);

  if (typeof MediaRecorder === "undefined") {
    throw new Error(
      "Tarayıcın MediaRecorder desteklemiyor. Güncel Chrome veya Edge kullanabilirsin."
    );
  }

  // Preload all scene images
  const images = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    pack.scenes.map(async (s) => {
      images.set(s.id, s.imageUrl ? await loadHtmlImage(s.imageUrl) : null);
    })
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D bağlamı oluşturulamadı.");
  }

  const fps = 30;
  const stream = canvas.captureStream(fps);

  const mimeCandidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const chosenMime =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "video/webm";

  const recorder = new MediaRecorder(stream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 4_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const totalSec = Math.max(
    1,
    pack.scenes.reduce((sum, s) => sum + s.durationSec, 0)
  );

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: chosenMime }));
    };
    recorder.onerror = () => reject(new Error("Video kaydı sırasında hata oluştu."));
  });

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
        channelWatermark,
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
  stream.getTracks().forEach((t) => t.stop());
  return donePromise;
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
    `- **Toplam Süre:** ~${pack.totalDurationSec} sn`,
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
      `- **Görsel Prompt (FLUX):** \`${s.visualPrompt}\``,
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
