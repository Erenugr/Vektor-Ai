"use client";

import { useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  DownloadSimple,
  MicrophoneStage,
  PaperPlaneTilt,
  SpinnerGap,
  Stop,
  WarningCircle,
} from "@phosphor-icons/react";
import { MarkdownRenderer } from "@/components/chat/markdown-renderer";
import {
  YOUTUBE_SKILLS,
  getYouTubeSkill,
  type YouTubeSkillId,
} from "@/lib/youtube/skills";
import { cn } from "@/lib/utils";

interface YouTubeSkillsPanelProps {
  voiceProfile: string;
  onSaveVoiceProfile: (next: string) => void;
}

export function YouTubeSkillsPanel({
  voiceProfile,
  onSaveVoiceProfile,
}: YouTubeSkillsPanelProps) {
  const [selectedSkillId, setSelectedSkillId] =
    useState<YouTubeSkillId>("yt-script");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showVoiceEditor, setShowVoiceEditor] = useState(false);
  const [copied, setCopied] = useState(false);
  const [abortCtrl, setAbortCtrl] = useState<AbortController | null>(null);

  const skill = getYouTubeSkill(selectedSkillId);

  async function handleRun(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const ctrl = new AbortController();
    setAbortCtrl(ctrl);
    setError(null);
    setOutput("");
    setLoading(true);

    try {
      const res = await fetch("/api/youtube/skill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skillId: selectedSkillId,
          input: input.trim(),
          voiceProfile,
        }),
        signal: ctrl.signal,
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? `İstek başarısız (HTTP ${res.status}).`);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setOutput(await res.text());
        return;
      }

      const decoder = new TextDecoder();
      let acc = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setOutput(acc);
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setError("Skill çalıştırılırken bağlantı hatası oluştu.");
      }
    } finally {
      setLoading(false);
      setAbortCtrl(null);
    }
  }

  async function handleCopy() {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  }

  function handleDownloadMd() {
    if (!output) return;
    const blob = new Blob([output], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedSkillId}-cikti.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left 11-Skill Picker */}
      <div className="space-y-2 lg:col-span-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            11 Vektor Video Becerisi
          </h2>
          <button
            type="button"
            onClick={() => setShowVoiceEditor((v) => !v)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
              showVoiceEditor
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-[#22314f] bg-[#121c33] text-slate-300 hover:border-sky-400/50"
            )}
          >
            <MicrophoneStage size={13} aria-hidden="true" />
            <span>Kanal Sesi Profili</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
          {YOUTUBE_SKILLS.map((item) => {
            const active = item.id === selectedSkillId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedSkillId(item.id);
                  setError(null);
                }}
                className={cn(
                  "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                  active
                    ? "border-sky-400/60 bg-[#15223d]"
                    : "border-[#1d2b46] bg-[#0d1424] hover:border-[#2e436c] hover:bg-[#111a2e]"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-emerald-300">
                    {item.command}
                  </span>
                  <span className="rounded bg-[#090d16] px-1.5 py-0.5 text-[10px] text-slate-400">
                    {item.category}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-slate-100">
                  {item.nameTr}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                  {item.taglineTr}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Runner + Output */}
      <div className="space-y-4 lg:col-span-8">
        {showVoiceEditor && (
          <div className="rounded-2xl border border-emerald-500/35 bg-[#0d1424] p-4">
            <label
              htmlFor="voice-md-editor"
              className="mb-1.5 block text-xs font-semibold text-emerald-300"
            >
              Kanal Sesi Profili (voice.md — Tüm 11 Skill Otomatik Okur)
            </label>
            <textarea
              id="voice-md-editor"
              rows={5}
              value={voiceProfile}
              onChange={(e) => onSaveVoiceProfile(e.target.value)}
              className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 font-mono text-xs leading-relaxed text-slate-200 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        )}

        <form
          onSubmit={handleRun}
          className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-xs font-semibold text-sky-300">
                {skill.command}
              </span>
              <h3 className="text-base font-semibold text-slate-100">
                {skill.nameTr}
              </h3>
            </div>
          </div>

          <div>
            <label
              htmlFor="yt-skill-input"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              {skill.inputLabelTr}
            </label>
            <textarea
              id="yt-skill-input"
              rows={4}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={skill.placeholderTr}
              className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200"
            >
              <WarningCircle size={15} className="mt-0.5 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            {loading ? (
              <button
                type="button"
                onClick={() => abortCtrl?.abort()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-400"
              >
                <Stop size={14} weight="fill" aria-hidden="true" />
                <span>Durdur</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <PaperPlaneTilt size={14} weight="fill" aria-hidden="true" />
                <span>{skill.command} Çalıştır</span>
              </button>
            )}
          </div>
        </form>

        {/* Output Card */}
        <div className="min-h-[320px] rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
          <div className="mb-3 flex items-center justify-between border-b border-[#1b2740] pb-2.5">
            <span className="text-xs font-semibold text-slate-200">
              Skill Çıktısı
            </span>
            {output && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1 text-xs text-slate-200 hover:border-sky-400/50"
                >
                  {copied ? (
                    <>
                      <Check size={13} className="text-emerald-400" />
                      <span>Kopyalandı</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} />
                      <span>Kopyala</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMd}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#22314f] bg-[#121c33] px-2.5 py-1 text-xs text-slate-200 hover:border-sky-400/50"
                >
                  <DownloadSimple size={13} />
                  <span>.md İndir</span>
                </button>
              </div>
            )}
          </div>

          {loading && !output ? (
            <div className="flex items-center gap-2 py-10 text-xs text-slate-400">
              <SpinnerGap size={16} className="animate-spin text-emerald-400" />
              <span>{skill.command} çalışıyor...</span>
            </div>
          ) : output ? (
            <MarkdownRenderer content={output} />
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              Sol listeden bir Vektor Video becerisi seçip konunu yazarak hemen
              çalıştırabilirsin.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
