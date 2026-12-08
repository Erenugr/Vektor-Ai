import { HOOK_FORMULAS } from "@/lib/youtube/hooks";

// ============================================================================
// 1. HOOK SCORER (Port of youtube-agent-skill/skills/yt-script/hookscore.py)
//    Bilingual EN + TR support with identical 60% mean + 40% weakest-link rule
// ============================================================================

const FILLER_WORDS = new Set([
  "basically", "actually", "literally", "just", "really", "very", "so", "kind",
  "sort", "like", "guys", "hey", "welcome", "today", "video", "subscribe", "channel",
  "merhaba", "selam", "arkadaşlar", "kanalıma", "hoş", "geldiniz", "bugün", "videoda",
  "abone", "olmayı", "unutmayın", "aslında", "gerçekten", "yani", "işte",
]);

const VAGUE_WORDS = new Set([
  "amazing", "incredible", "insane", "crazy", "huge", "massive", "game", "changer",
  "secret", "powerful", "ultimate", "best", "revolutionary", "mind", "blowing",
  "unbelievable", "inanılmaz", "muhteşem", "efsane", "harika", "müthiş", "devasa",
  "çılgın", "kusursuz", "süper", "mükemmel",
]);

const CONCRETE_RE =
  /(\b\d[\d,.]*\s?(%|k|m|x|s|sn|dk|saat|gün|hafta|ay|yıl|second|minute|hour|day|week|month|year)?\b|%\s?\d+|\$\d+|₺\d+)/gi;
const YOU_RE =
  /\b(you|your|you're|yourself|sen|senin|sana|seni|siz|sizin|videon|kanalın|yapıyorsun|izliyorsun|istiyorsan)\b/gi;
const STAKE_RE =
  /\b(lose|lost|wasting|waste|quit|fail|broke|cost|risk|before|stop|never|die|dying|dead|kaybet|kaybediyorsun|boşa|bırak|hata|yanlış|risk|sakın|asla|ölüyor|bitiyor|düşüyor|kaçır)\b/gi;
const CURIOSITY_RE =
  /\b(why|how|what|which|until|before|but|nobody|almost|except|reason|actually|neden|nasıl|hangi|ama|fakat|kimse|neredeyse|sebep|fark|gizli|gerçek|tek)\b/gi;
const CLOSED_GAP_RE =
  /\b(because|so that|which means|çünkü|bu yüzden|dolayısıyla)\b/i;

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-zçğıöşü0-9'%$.₺]+/gi) ?? [];
}

export interface HookScoreResult {
  hook: string;
  wordCount: number;
  formulaId: string | null;
  formulaName: string;
  verdict: number;
  grade: "Güçlü" | "Geliştirilebilir" | "Zayıf";
  properties: {
    specificity: number;
    address: number;
    stakes: number;
    curiosity: number;
    brevity: number;
  };
  weakestProperty: string;
  feedbackTr: string;
}

export function classifyHookFormula(text: string): { id: string | null; name: string } {
  let bestId: string | null = null;
  let bestName = "Özel / Serbest";
  let maxHits = 0;

  for (const formula of HOOK_FORMULAS) {
    let hits = 0;
    for (const pattern of formula.match) {
      try {
        if (new RegExp(pattern, "i").test(text)) {
          hits += 1;
        }
      } catch {
        // Ignore invalid pattern
      }
    }
    if (hits > maxHits) {
      maxHits = hits;
      bestId = formula.id;
      bestName = formula.nameTr;
    }
  }

  return { id: bestId, name: bestName };
}

export function scoreHook(hookText: string): HookScoreResult {
  const t = hookText.trim();
  const w = tokenize(t);
  const wordCount = w.length;

  // Specificity
  let specificity = 0;
  if (wordCount > 0) {
    const nums = (t.match(CONCRETE_RE) ?? []).length;
    const vague = w.filter((x) => VAGUE_WORDS.has(x)).length;
    const filler = w.filter((x) => FILLER_WORDS.has(x)).length;
    const properNouns = t
      .split(/\s+/)
      .slice(1)
      .filter((tok) => /^[A-ZÇĞİÖŞÜ]/.test(tok)).length;
    specificity = Math.max(
      0,
      Math.min(100, 34 + nums * 22 - vague * 16 - filler * 5 + Math.min(18, properNouns * 6))
    );
  }

  // Direct address
  const youHits = (t.match(YOU_RE) ?? []).length;
  const firstSix = t.split(/\s+/).slice(0, 6).join(" ");
  const earlyYou = YOU_RE.test(firstSix) ? 30 : 0;
  YOU_RE.lastIndex = 0;
  const address = Math.max(0, Math.min(100, 26 + youHits * 20 + earlyYou));

  // Stakes
  const stakeHits = (t.match(STAKE_RE) ?? []).length;
  const hasConcrete = CONCRETE_RE.test(t);
  CONCRETE_RE.lastIndex = 0;
  const stakes = Math.max(0, Math.min(100, 22 + stakeHits * 26 + (hasConcrete ? 14 : 0)));

  // Curiosity
  const curiosityHits = (t.match(CURIOSITY_RE) ?? []).length;
  const endsWithQ = t.endsWith("?") ? 18 : 0;
  const closedPenalty = CLOSED_GAP_RE.test(t) ? -18 : 0;
  const curiosity = Math.max(
    0,
    Math.min(100, 24 + curiosityHits * 17 + endsWithQ + closedPenalty)
  );

  // Brevity (9–24 words lands inside ~10s at 150 wpm)
  let brevity = 0;
  if (wordCount > 0) {
    if (wordCount >= 9 && wordCount <= 24) {
      brevity = 100;
    } else if (wordCount < 9) {
      brevity = Math.max(30, 100 - (9 - wordCount) * 11);
    } else {
      brevity = Math.max(10, 100 - (wordCount - 24) * 7);
    }
  }

  const entries: Array<[string, number, string]> = [
    ["Özgüllük", specificity, "Somut bir sayı, süre veya isim ekle; boş sıfatları çıkar."],
    ["Doğrudan Hitap", address, "İlk 6 kelimede izleyiciye ('sen/senin') doğrudan seslen."],
    ["Risk / Kazanç", stakes, "İzleyicinin ne kaybedeceğini veya ne kazanacağını netleştir."],
    ["Merak Boşluğu", curiosity, "Cevabı hemen verme; açık bir soru veya zıtlık bırak."],
    ["Kısalık", brevity, "Kancayı 9–24 kelime arasına (yaklaşık 8–10 sn) sığdır."],
  ];

  const scores = entries.map((e) => e[1]);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const weakest = entries.reduce((min, cur) => (cur[1] < min[1] ? cur : min), entries[0]);

  // Exact weakest-link formula from hookscore.py: 60% mean + 40% weakest
  const verdict = Math.round(mean * 0.6 + weakest[1] * 0.4);
  const grade =
    verdict >= 70 ? "Güçlü" : verdict >= 50 ? "Geliştirilebilir" : "Zayıf";

  const formula = classifyHookFormula(t);

  return {
    hook: t,
    wordCount,
    formulaId: formula.id,
    formulaName: formula.name,
    verdict,
    grade,
    properties: { specificity, address, stakes, curiosity, brevity },
    weakestProperty: weakest[0],
    feedbackTr:
      verdict >= 75
        ? `Dengeli ve yüksek tutucu kanca. En zayıf halka: ${weakest[0]} (${weakest[1]}).`
        : `${weakest[0]} zayıf (${weakest[1]}/100): ${weakest[2]}`,
  };
}

// ============================================================================
// 2. TITLE + THUMBNAIL LINTER (Port of skills/yt-package/title.py)
// ============================================================================

const TITLE_STOP = new Set([
  "the", "a", "an", "of", "for", "to", "in", "on", "and", "or", "is", "are",
  "with", "your", "you", "my", "i", "this", "that", "it", "how", "what", "why",
  "ve", "veya", "bir", "bu", "şu", "ile", "için", "da", "de", "mi", "mı", "nasıl", "neden", "ne",
]);

export interface TitleLintResult {
  title: string;
  thumb: string;
  chars: number;
  mobilePreview: string;
  desktopPreview: string;
  score: number;
  issues: Array<{ code: string; message: string }>;
  good: string[];
}

export function lintTitleAndThumb(title: string, thumb = ""): TitleLintResult {
  const t = title.trim();
  const th = thumb.trim();
  const n = t.length;
  const issues: Array<{ code: string; message: string }> = [];
  const good: string[] = [];

  const DESKTOP = 60;
  const MOBILE = 40;
  const HARD = 100;

  if (n === 0) {
    issues.push({ code: "empty", message: "Başlık boş olamaz." });
  } else if (n > HARD) {
    issues.push({ code: "length", message: `${n} karakter — YouTube üst sınırı ${HARD} karakterdir.` });
  } else if (n > DESKTOP) {
    issues.push({ code: "length", message: `${n} karakter — masaüstü aramada ${DESKTOP}. karakterden sonra kesilir.` });
  } else {
    good.push(`${n} karakter — masaüstü ${DESKTOP} karakter sınırının içinde.`);
  }

  const mobilePreview =
    n > MOBILE ? `${t.slice(0, MOBILE).replace(/\s+\S*$/, "")}...` : t;
  const desktopPreview =
    n > DESKTOP ? `${t.slice(0, DESKTOP).replace(/\s+\S*$/, "")}...` : t;

  if (n > MOBILE) {
    issues.push({
      code: "mobile",
      message: `Mobil akışta yaklaşık "${mobilePreview}" görünür — ana konu başta mı kontrol et.`,
    });
  }

  const allCaps = t
    .split(/\s+/)
    .filter((w) => w.length > 2 && w === w.toUpperCase() && /[A-ZÇĞİÖŞÜ]/.test(w));
  if (allCaps.length > 2) {
    issues.push({
      code: "shouting",
      message: `${allCaps.length} adet TAMAMEN BÜYÜK kelime — 2'den fazlası spam algısı yaratır.`,
    });
  } else if (allCaps.length > 0) {
    good.push(`Vurgu için ${allCaps.length} büyük harfli kelime (dengeli).`);
  }

  const titleWords = tokenize(t);
  const vagueFound = [...new Set(titleWords.filter((w) => VAGUE_WORDS.has(w)))];
  if (vagueFound.length > 0) {
    issues.push({
      code: "vague",
      message: `Belirsiz sıfatlar (${vagueFound.join(", ")}) — somut rakam, tarih veya isimle değiştir.`,
    });
  }

  const nums = t.match(/\d[\d,.]*%?/g) ?? [];
  if (nums.length > 0) {
    good.push(`Somut sayı içeriyor (${nums.slice(0, 3).join(", ")}).`);
  } else if (n > 0) {
    issues.push({
      code: "no-number",
      message: "Sayı, tarih veya somut veri yok — CTR artırmak için tek bir net rakam ekle.",
    });
  }

  if (t.endsWith("?")) {
    good.push("Başlıkta merak uyandıran açık soru var.");
  }

  const front = titleWords.slice(0, 3).filter((w) => !TITLE_STOP.has(w));
  if (n > 0 && front.length === 0) {
    issues.push({
      code: "front-load",
      message: "İlk 3 kelime dolgu sözcüklerden oluşuyor — konuyu başa çek.",
    });
  }

  if (th) {
    const thumbWords = tokenize(th);
    const tw = new Set(titleWords.filter((w) => !TITLE_STOP.has(w)));
    const hw = new Set(thumbWords.filter((w) => !TITLE_STOP.has(w)));
    const shared = [...tw].filter((w) => hw.has(w));
    if (shared.length > 0) {
      issues.push({
        code: "duplicate",
        message: `Kapak yazısı başlığı tekrar ediyor (${shared.join(", ")}) — kapak başlığın söylemediğini söylemeli.`,
      });
    } else {
      good.push("Başlık ve kapak yazısı birbirini tekrar etmiyor.");
    }

    if (thumbWords.length > 3) {
      issues.push({
        code: "thumb-length",
        message: `Kapakta ${thumbWords.length} kelime var — mobil akışta okunabilirlik için en fazla 3 kelime önerilir.`,
      });
    } else {
      good.push(`Kapak yazısı ideal uzunlukta (${thumbWords.length} kelime).`);
    }
  }

  const score = Math.max(0, Math.min(100, 100 - 14 * issues.length + 4 * good.length));

  return {
    title: t,
    thumb: th,
    chars: n,
    mobilePreview,
    desktopPreview,
    score,
    issues,
    good,
  };
}

// ============================================================================
// 3. SRT PARSER, EDIT DECISION LIST (deadair.py) & CHAPTERS (chapters.py)
// ============================================================================

export interface SrtCue {
  start: number;
  end: number;
  text: string;
}

const FILLER_ONLY_RE =
  /^[\s,.-]*((um+|uh+|er+|ah+|ee+|ıı+|şey|yani|so|okay|ok|tamam|evet|right|yeah|like|anyway|basically|actually|you know|i mean|hold on)[\s,.-]*)+$/i;

function parseSrtTimestamp(raw: string): number {
  const s = raw.trim().replace(",", ".");
  const parts = s.split(":");
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  return Number(parts[0]) * 60 + Number(parts[1]);
}

export function formatMmSs(totalSec: number): string {
  const t = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export function parseSrtOrVtt(raw: string): SrtCue[] {
  const lines = raw.split(/\r?\n/);
  const cues: SrtCue[] = [];
  let current: { start: number; end: number; textLines: string[] } | null = null;

  for (const line of lines) {
    const match = line.match(/^\s*(\d[\d:.,]+)\s*-->\s*(\d[\d:.,]+)/);
    if (match) {
      if (current && current.textLines.length > 0) {
        cues.push({
          start: current.start,
          end: current.end,
          text: current.textLines.join(" ").trim(),
        });
      }
      current = {
        start: parseSrtTimestamp(match[1]),
        end: parseSrtTimestamp(match[2]),
        textLines: [],
      };
    } else if (current && line.trim() && !/^\d+$/.test(line.trim())) {
      current.textLines.push(line.trim());
    }
  }

  if (current && current.textLines.length > 0) {
    cues.push({
      start: current.start,
      end: current.end,
      text: current.textLines.join(" ").trim(),
    });
  }

  return cues;
}

export interface EdlCut {
  kind: "DEAD" | "FILLER" | "REPEAT";
  start: number;
  end: number;
  duration: number;
  why: string;
}

export interface EdlAnalysisResult {
  cueCount: number;
  originalDuration: number;
  removedDuration: number;
  finalDuration: number;
  percentShorter: number;
  cuts: EdlCut[];
}

export function analyzeSrtEdl(rawSrt: string, floorSec = 0.45): EdlAnalysisResult {
  const cues = parseSrtOrVtt(rawSrt);
  if (cues.length === 0) {
    return {
      cueCount: 0,
      originalDuration: 0,
      removedDuration: 0,
      finalDuration: 0,
      percentShorter: 0,
      cuts: [],
    };
  }

  const dur = cues[cues.length - 1].end;
  const cuts: EdlCut[] = [];
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-zçğıöşü ]/gi, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

  for (let i = 0; i < cues.length; i++) {
    const { start, end, text } = cues[i];
    if (FILLER_ONLY_RE.test(text)) {
      cuts.push({
        kind: "FILLER",
        start,
        end,
        duration: Number((end - start).toFixed(2)),
        why: `Dolgu ifade: "${text.slice(0, 40)}"`,
      });
    }

    if (i > 0) {
      const gap = start - cues[i - 1].end;
      if (gap > floorSec) {
        const keep = floorSec / 2;
        const cutStart = Number((cues[i - 1].end + keep).toFixed(2));
        const cutEnd = Number((start - keep).toFixed(2));
        if (cutEnd > cutStart) {
          cuts.push({
            kind: "DEAD",
            start: cutStart,
            end: cutEnd,
            duration: Number((cutEnd - cutStart).toFixed(2)),
            why: `${gap.toFixed(2)} sn sessizlik`,
          });
        }
      }
    }

    if (text.trim() && !FILLER_ONLY_RE.test(text)) {
      let j = i - 1;
      while (j >= 0 && (FILLER_ONLY_RE.test(cues[j].text) || !cues[j].text.trim())) {
        j -= 1;
      }
      if (j >= 0) {
        const prev = norm(cues[j].text).slice(0, 5);
        const cur = norm(text).slice(0, 5);
        if (prev.length >= 3 && prev.join(" ") === cur.join(" ")) {
          cuts.push({
            kind: "REPEAT",
            start: cues[j].start,
            end: cues[j].end,
            duration: Number((cues[j].end - cues[j].start).toFixed(2)),
            why: `Tekrar çekim: "${prev.join(" ")}"`,
          });
        }
      }
    }
  }

  cuts.sort((a, b) => a.start - b.start);
  const removed = cuts.reduce((sum, c) => sum + c.duration, 0);
  const finalDur = Math.max(0, dur - removed);

  return {
    cueCount: cues.length,
    originalDuration: Number(dur.toFixed(2)),
    removedDuration: Number(removed.toFixed(2)),
    finalDuration: Number(finalDur.toFixed(2)),
    percentShorter: dur > 0 ? Number(((removed / dur) * 100).toFixed(1)) : 0,
    cuts,
  };
}

export interface ChapterItem {
  start: number;
  label: string;
  draftTitle: string;
  seconds: number;
}

export interface ChapterAnalysisResult {
  valid: boolean;
  chapters: ChapterItem[];
  blockText: string;
}

export function generateChaptersFromSrt(
  rawSrt: string,
  targetCount = 6
): ChapterAnalysisResult {
  const cues = parseSrtOrVtt(rawSrt);
  if (cues.length < 4) {
    return { valid: false, chapters: [], blockText: "" };
  }

  const dur = cues[cues.length - 1].end;
  const kw = (text: string) =>
    new Set(
      tokenize(text).filter((w) => w.length >= 4 && !TITLE_STOP.has(w))
    );

  const candidates: Array<{ score: number; start: number }> = [];
  for (let i = 1; i < cues.length; i++) {
    const gap = Math.max(0, cues[i].start - cues[i - 1].end);
    const before = cues
      .slice(Math.max(0, i - 10), i)
      .map((c) => c.text)
      .join(" ");
    const after = cues
      .slice(i, i + 10)
      .map((c) => c.text)
      .join(" ");
    const kb = kw(before);
    const ka = kw(after);
    const unionSize = new Set([...kb, ...ka]).size;
    const interSize = [...kb].filter((w) => ka.has(w)).length;
    const shift = unionSize > 0 ? 1 - interSize / unionSize : 0;
    candidates.push({ score: gap * 1.6 + shift * 3.2, start: cues[i].start });
  }

  candidates.sort((a, b) => b.score - a.score);

  const MIN_SEC = 10;
  const picked: number[] = [0];
  for (const cand of candidates) {
    if (picked.length >= targetCount) break;
    if (
      picked.every((p) => Math.abs(cand.start - p) >= MIN_SEC) &&
      dur - cand.start >= MIN_SEC
    ) {
      picked.push(cand.start);
    }
  }

  picked.sort((a, b) => a - b);

  const chapters: ChapterItem[] = picked.map((t, idx) => {
    const end = idx + 1 < picked.length ? picked[idx + 1] : dur;
    const sectionText = cues
      .filter((c) => c.start >= t && c.end <= end)
      .map((c) => c.text)
      .join(" ");
    const words = [...kw(sectionText)];
    words.sort(
      (a, b) =>
        sectionText.toLowerCase().split(b).length -
        sectionText.toLowerCase().split(a).length
    );
    const draftTitle =
      idx === 0
        ? "Giriş"
        : words
            .slice(0, 3)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(" ") || `Bölüm ${idx + 1}`;
    return {
      start: Number(t.toFixed(1)),
      label: formatMmSs(t),
      draftTitle,
      seconds: Number((end - t).toFixed(1)),
    };
  });

  const valid =
    chapters.length >= 3 &&
    chapters[0].start === 0 &&
    chapters.every((c) => c.seconds >= MIN_SEC);

  const blockText = chapters.map((c) => `${c.label} ${c.draftTitle}`).join("\n");

  return { valid, chapters, blockText };
}

// ============================================================================
// 4. RETENTION CSV ANALYZER (Port of skills/yt-retention/retention.py)
// ============================================================================

export interface RetentionAnalysisResult {
  points: number;
  startPct: number;
  endPct: number;
  hookLeakPct: number;
  hookVerdict: "Sağlıklı" | "Sızıntı Var" | "Kritik Kayıp";
  cliffs: Array<{ position: string; lostPct: number }>;
  slidePerStep: number;
  adviceTr: string;
}

export function analyzeRetentionCsv(csvText: string): RetentionAnalysisResult | null {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) return null;

  const rows: Array<{ x: number; y: number }> = [];
  for (const line of lines) {
    const cols = line.split(/[,;\t]/).map((c) => c.replace(/["%]/g, "").trim());
    if (cols.length < 2) continue;
    const x = Number(cols[0]);
    const y = Number(cols[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      rows.push({ x, y });
    }
  }

  if (rows.length < 4) return null;

  const startPct = rows[0].y;
  const endPct = rows[rows.length - 1].y;
  const hookIdx = Math.max(1, Math.min(rows.length - 1, Math.round(rows.length * 0.12)));
  const hookLeakPct = Number(Math.max(0, startPct - rows[hookIdx].y).toFixed(1));

  const hookVerdict: RetentionAnalysisResult["hookVerdict"] =
    hookLeakPct < 25 ? "Sağlıklı" : hookLeakPct < 40 ? "Sızıntı Var" : "Kritik Kayıp";

  const cliffs: Array<{ position: string; lostPct: number }> = [];
  for (let i = 1; i < rows.length; i++) {
    const drop = rows[i - 1].y - rows[i].y;
    if (drop >= 2.2) {
      cliffs.push({
        position: `%${Math.round((i / (rows.length - 1)) * 100)} (nokta ${rows[i].x})`,
        lostPct: Number(drop.toFixed(1)),
      });
    }
  }
  cliffs.sort((a, b) => b.lostPct - a.lostPct);

  const midStart = Math.floor(rows.length * 0.2);
  const midEnd = Math.floor(rows.length * 0.85);
  const midSteps = Math.max(1, midEnd - midStart);
  const slidePerStep = Number(
    ((rows[midStart].y - rows[midEnd].y) / midSteps).toFixed(2)
  );

  const adviceTr =
    hookLeakPct >= 25
      ? "İlk 15-30 saniyede yüksek kayıp var: kanal girişini kaldır, ilk cümlede başlığın sözünü hemen doğrula."
      : cliffs.length > 0
        ? `Özellikle ${cliffs[0].position} noktasında -%${cliffs[0].lostPct} ani düşüş var — o saniyedeki kurguyu sıkılaştır.`
        : "Büyük düşüş uçurumu yok; orta bölüm temposunu B-roll ve görsel değişimlerle hızlandır.";

  return {
    points: rows.length,
    startPct: Number(startPct.toFixed(1)),
    endPct: Number(endPct.toFixed(1)),
    hookLeakPct,
    hookVerdict,
    cliffs: cliffs.slice(0, 6),
    slidePerStep,
    adviceTr,
  };
}
