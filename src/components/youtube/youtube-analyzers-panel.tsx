"use client";

import { useMemo, useState } from "react";
import {
  ChartLineDown,
  Check,
  CheckCircle,
  Copy,
  FileText,
  Lightning,
  Sparkle,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  analyzeRetentionCsv,
  analyzeSrtEdl,
  formatMmSs,
  generateChaptersFromSrt,
  lintTitleAndThumb,
  scoreHook,
} from "@/lib/youtube/analyzers";
import { HOOK_FORMULAS } from "@/lib/youtube/hooks";
import { cn } from "@/lib/utils";

type AnalyzerTab = "hook" | "title" | "srt" | "retention";

const SAMPLE_SRT = `1
00:00:00,000 --> 00:00:04,200
Videolarının 30. saniyede ölmesinin tek sebebi giriş cümlen.

2
00:00:05,400 --> 00:00:06,200
yani

3
00:00:06,500 --> 00:00:11,800
Bugün 3 adımda bu sorunu tamamen çözeceğiz.

4
00:00:13,100 --> 00:00:19,500
Birinci adım: başlığın verdiği sözü ilk cümlede doğrula.

5
00:00:20,800 --> 00:00:25,000
İkinci adım: kapak yazısı başlığı tekrar etmesin.

6
00:00:25,100 --> 00:00:31,400
İkinci adım: kapak yazısı başlığı asla tekrar etmesin ve max 3 kelime olsun.

7
00:00:33,200 --> 00:00:46,000
Üçüncü adım: her 6 saniyede bir ekranda yeni görsel veya B-roll kullan.`;

const SAMPLE_CSV = `time,retention
0,100
5,88
10,74
15,69
20,66
25,64
30,52
35,50
40,49
50,47
60,44
70,38
80,36
90,34
100,31`;

export function YouTubeAnalyzersPanel() {
  const [tool, setTool] = useState<AnalyzerTab>("hook");
  const [hookInput, setHookInput] = useState(
    "YouTube'a başlayanların %97'si 30. videodan önce bırakıyor. Kalan %3'ün ilk 15 saniyede yaptığı tek fark şu."
  );
  const [titleInput, setTitleInput] = useState(
    "7 Ayda 400'den 200.000 Aboneye: Tek Format Stratejisi"
  );
  const [thumbInput, setThumbInput] = useState("TEK FORMAT");
  const [srtInput, setSrtInput] = useState(SAMPLE_SRT);
  const [csvInput, setCsvInput] = useState(SAMPLE_CSV);
  const [copiedChapters, setCopiedChapters] = useState(false);

  const hookResult = useMemo(() => scoreHook(hookInput), [hookInput]);
  const titleResult = useMemo(
    () => lintTitleAndThumb(titleInput, thumbInput),
    [titleInput, thumbInput]
  );
  const edlResult = useMemo(() => analyzeSrtEdl(srtInput, 0.45), [srtInput]);
  const chaptersResult = useMemo(
    () => generateChaptersFromSrt(srtInput, 6),
    [srtInput]
  );
  const retentionResult = useMemo(
    () => analyzeRetentionCsv(csvInput),
    [csvInput]
  );

  async function copyChapters() {
    if (!chaptersResult.blockText) return;
    try {
      await navigator.clipboard.writeText(chaptersResult.blockText);
      setCopiedChapters(true);
      window.setTimeout(() => setCopiedChapters(false), 1500);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className="space-y-5">
      {/* Sub-tool Selector */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "hook", label: "Hook Skorlayıcı (21 Formül)", icon: Sparkle },
            { id: "title", label: "Başlık + Kapak Linter", icon: Lightning },
            { id: "srt", label: "SRT Kurgu & Bölüm", icon: FileText },
            { id: "retention", label: "Retention CSV Analizi", icon: ChartLineDown },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTool(item.id)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors",
                active
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                  : "border-[#1f2d4a] bg-[#0d1424] text-slate-300 hover:border-[#324873] hover:text-white"
              )}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. HOOK SCORER */}
      {tool === "hook" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
            <div>
              <label
                htmlFor="analyzer-hook"
                className="mb-1.5 block text-xs font-semibold text-slate-200"
              >
                İlk 15 Saniye Açılış Kancan (Anlık Skor — API Harcamaz)
              </label>
              <textarea
                id="analyzer-hook"
                rows={4}
                value={hookInput}
                onChange={(e) => setHookInput(e.target.value)}
                placeholder="Açılış cümleni yaz..."
                className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Genel Kanca Skoru (60% Ort. + 40% En Zayıf Halka)
                </p>
                <p className="mt-1 font-mono text-3xl font-bold text-slate-50">
                  {hookResult.verdict}
                  <span className="text-base text-slate-400"> / 100</span>
                </p>
              </div>
              <div className="text-right">
                <span
                  className={cn(
                    "inline-block rounded-full border px-3 py-1 font-mono text-xs font-semibold",
                    hookResult.verdict >= 70
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : hookResult.verdict >= 50
                        ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                        : "border-red-500/40 bg-red-500/15 text-red-300"
                  )}
                >
                  {hookResult.grade}
                </span>
                <p className="mt-1.5 font-mono text-[11px] text-sky-300">
                  Formül: {hookResult.formulaName} · {hookResult.wordCount} kelime
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {(
                [
                  ["Özgüllük (Rakam/Somutluk)", hookResult.properties.specificity],
                  ["Doğrudan Hitap (Sen/Siz)", hookResult.properties.address],
                  ["Risk / Kazanç Gerilimi", hookResult.properties.stakes],
                  ["Merak Boşluğu", hookResult.properties.curiosity],
                  ["Kısalık (9-24 Kelime)", hookResult.properties.brevity],
                ] as const
              ).map(([label, val]) => (
                <div key={label}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-slate-300">{label}</span>
                    <span className="font-mono text-slate-200">{val}/100</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#162138]">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        val >= 70
                          ? "bg-emerald-400"
                          : val >= 45
                            ? "bg-sky-400"
                            : "bg-amber-400"
                      )}
                      style={{ width: `${val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <p className="rounded-xl border border-[#22314f] bg-[#10182b] p-3 text-xs leading-relaxed text-slate-300">
              {hookResult.feedbackTr}
            </p>
          </div>

          {/* 21 Hook Formulas Reference */}
          <div className="flex max-h-[540px] flex-col rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
            <h3 className="mb-1 text-sm font-semibold text-slate-100">
              21 Kanıtlanmış Kanca Formülü (Tıkla &amp; Dene)
            </h3>
            <p className="mb-3 text-xs text-slate-400">
              Vektor Video kütüphanesindeki tüm kanıtlanmış kanca formülleri:
            </p>
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {HOOK_FORMULAS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHookInput(f.exampleTr)}
                  className="block w-full cursor-pointer rounded-xl border border-[#1d2b46] bg-[#0a101f] p-3 text-left transition-colors hover:border-sky-400/50 hover:bg-[#111b31]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-sky-300">
                      {f.nameTr}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {f.name}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">{f.shapeTr}</p>
                  <p className="mt-1 text-[11px] italic text-slate-400">
                    &ldquo;{f.exampleTr}&rdquo;
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. TITLE + THUMBNAIL LINTER */}
      {tool === "title" && (
        <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <label
                htmlFor="lint-title"
                className="mb-1.5 block text-xs font-semibold text-slate-200"
              >
                YouTube Video Başlığı ({titleResult.chars}/60 karakter)
              </label>
              <input
                id="lint-title"
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="lint-thumb"
                className="mb-1.5 block text-xs font-semibold text-slate-200"
              >
                Kapak (Thumbnail) Yazısı (Max 3 Kelime)
              </label>
              <input
                id="lint-thumb"
                type="text"
                value={thumbInput}
                onChange={(e) => setThumbInput(e.target.value)}
                className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3.5 py-2.5 font-mono text-sm uppercase text-emerald-300 focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-3.5">
              <p className="text-[11px] text-slate-400">Paketleme Skoru</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-50">
                {titleResult.score} / 100
              </p>
            </div>
            <div className="rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-3.5">
              <p className="text-[11px] text-slate-400">
                Mobil Akış Görünümü (~40 krk)
              </p>
              <p className="mt-1 text-xs font-medium text-slate-200">
                {titleResult.mobilePreview || "—"}
              </p>
            </div>
            <div className="rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-3.5">
              <p className="text-[11px] text-slate-400">
                Masaüstü Arama (~60 krk)
              </p>
              <p className="mt-1 text-xs font-medium text-slate-200">
                {titleResult.desktopPreview || "—"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-4">
              <p className="text-xs font-semibold text-amber-300">
                Uyarılar ({titleResult.issues.length})
              </p>
              {titleResult.issues.length === 0 ? (
                <p className="text-xs text-emerald-300">
                  Hiçbir sorun tespit edilmedi!
                </p>
              ) : (
                titleResult.issues.map((iss, i) => (
                  <p
                    key={i}
                    className="flex items-start gap-2 text-xs text-slate-300"
                  >
                    <WarningCircle
                      size={15}
                      className="mt-0.5 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <span>{iss.message}</span>
                  </p>
                ))
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-4">
              <p className="text-xs font-semibold text-emerald-300">
                Güçlü Yönler ({titleResult.good.length})
              </p>
              {titleResult.good.map((g, i) => (
                <p
                  key={i}
                  className="flex items-start gap-2 text-xs text-slate-300"
                >
                  <CheckCircle
                    size={15}
                    className="mt-0.5 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{g}</span>
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. SRT EDL & CHAPTERS */}
      {tool === "srt" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="srt-box"
                className="text-xs font-semibold text-slate-200"
              >
                SRT / VTT Altyazı Metni
              </label>
              <button
                type="button"
                onClick={() => setSrtInput(SAMPLE_SRT)}
                className="cursor-pointer rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1 text-[11px] text-sky-300 hover:border-sky-400/50"
              >
                Örnek SRT Yükle
              </button>
            </div>
            <textarea
              id="srt-box"
              rows={12}
              value={srtInput}
              onChange={(e) => setSrtInput(e.target.value)}
              className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 font-mono text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-100">
                  Kurgu Kesim Listesi (EDL — deadair.py)
                </h3>
                <span className="font-mono text-[11px] text-emerald-300">
                  -{edlResult.removedDuration}s (%{edlResult.percentShorter}{" "}
                  kısalır)
                </span>
              </div>
              {edlResult.cuts.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Kesilecek boşluk, dolgu veya tekrar bulunamadı.
                </p>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {edlResult.cuts.map((c, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#1d2b46] bg-[#0a101f] px-3 py-1.5 text-xs"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                            c.kind === "DEAD"
                              ? "bg-sky-500/15 text-sky-300"
                              : c.kind === "FILLER"
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-rose-500/15 text-rose-300"
                          )}
                        >
                          {c.kind}
                        </span>
                        <span className="font-mono text-[11px] text-slate-300">
                          {formatMmSs(c.start)} → {formatMmSs(c.end)}
                        </span>
                      </span>
                      <span className="truncate text-[11px] text-slate-400">
                        {c.why}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-100">
                  YouTube Bölümleri (chapters.py)
                </h3>
                <button
                  type="button"
                  onClick={copyChapters}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1 text-[11px] text-slate-200 hover:border-sky-400/50"
                >
                  {copiedChapters ? (
                    <>
                      <Check size={12} className="text-emerald-400" />
                      <span>Kopyalandı</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} />
                      <span>Kopyala</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="rounded-xl border border-[#1d2b46] bg-[#090d16] p-3 font-mono text-xs text-slate-200">
                {chaptersResult.blockText ||
                  "En az 3 bölüm (her biri >=10 sn) oluşturmak için daha uzun SRT yapıştır."}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* 4. RETENTION CSV */}
      {tool === "retention" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="ret-csv"
                className="text-xs font-semibold text-slate-200"
              >
                YouTube Studio Retention CSV Verisi
              </label>
              <button
                type="button"
                onClick={() => setCsvInput(SAMPLE_CSV)}
                className="cursor-pointer rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1 text-[11px] text-sky-300 hover:border-sky-400/50"
              >
                Örnek CSV Yükle
              </button>
            </div>
            <textarea
              id="ret-csv"
              rows={11}
              value={csvInput}
              onChange={(e) => setCsvInput(e.target.value)}
              className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 font-mono text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-100">
              İzlenme Tutma Raporu (retention.py)
            </h3>
            {retentionResult ? (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-3">
                    <p className="text-[11px] text-slate-400">Kanca Kaybı</p>
                    <p className="mt-1 font-mono text-xl font-bold text-slate-50">
                      -%{retentionResult.hookLeakPct}
                    </p>
                    <p className="text-[10px] text-sky-300">
                      {retentionResult.hookVerdict}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-3">
                    <p className="text-[11px] text-slate-400">Bitiş Tutma</p>
                    <p className="mt-1 font-mono text-xl font-bold text-emerald-300">
                      %{retentionResult.endPct}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Başlangıç %{retentionResult.startPct}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f2d4a] bg-[#0a101f] p-3">
                    <p className="text-[11px] text-slate-400">Orta Eğim</p>
                    <p className="mt-1 font-mono text-xl font-bold text-slate-100">
                      {retentionResult.slidePerStep}%
                    </p>
                    <p className="text-[10px] text-slate-400">adım başına</p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-200">
                    Ani Düşüş Uçurumları ({retentionResult.cliffs.length})
                  </p>
                  {retentionResult.cliffs.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Sert bir düşüş uçurumu tespit edilmedi.
                    </p>
                  ) : (
                    retentionResult.cliffs.map((c, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs text-red-200"
                      >
                        <span>{c.position}</span>
                        <span className="font-mono font-semibold">
                          -%{c.lostPct}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <p className="rounded-xl border border-[#22314f] bg-[#10182b] p-3 text-xs leading-relaxed text-slate-300">
                  {retentionResult.adviceTr}
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-400">
                Geçerli 2 sütunlu CSV verisi yapıştır (zaman, yüzde).
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
