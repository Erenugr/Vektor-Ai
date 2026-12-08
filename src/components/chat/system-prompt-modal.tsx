"use client";

import { useEffect, useState } from "react";
import { SlidersHorizontal, X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

const PRESETS = [
  {
    id: "default",
    label: "Varsayılan Vektor",
    prompt: "",
  },
  {
    id: "architect",
    label: "Yazılım Mimarı",
    prompt:
      "Kıdemli bir yazılım mimarı gibi yanıt ver. Temiz, üretim kalitesinde kod yaz; güvenlik, performans ve ölçeklenebilirlik konularına özellikle dikkat et. Türkçe ve net açıkla.",
  },
  {
    id: "concise",
    label: "Kısa ve Net",
    prompt:
      "Gereksiz giriş ve tekrar olmadan, doğrudan sonuca odaklı, maddeli ve kısa Türkçe yanıtlar ver.",
  },
  {
    id: "analyst",
    label: "Strateji & Analiz",
    prompt:
      "Konuları artı/eksi, riskler ve somut aksiyon adımları şeklinde yapılandırarak analitik bir Türkçe üslupla yanıtla.",
  },
];

interface SystemPromptModalProps {
  open: boolean;
  value: string;
  onSave: (nextPrompt: string) => void;
  onClose: () => void;
}

function SystemPromptModalDialog({
  initialValue,
  onSave,
  onClose,
}: {
  initialValue: string;
  onSave: (nextPrompt: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initialValue);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-prompt-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#243454] bg-[#0e1628] p-6 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/25 bg-sky-500/10 text-sky-400">
              <SlidersHorizontal size={18} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="system-prompt-title"
                className="text-base font-semibold text-slate-100"
              >
                Sistem Komutu (Asistan Rolü)
              </h2>
              <p className="text-xs text-slate-400">
                Bu sohbette yapay zekânın üslubunu ve davranış kurallarını belirle.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#192540] hover:text-slate-100"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => {
            const active = draft.trim() === preset.prompt.trim();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDraft(preset.prompt)}
                className={cn(
                  "cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                    : "border-[#22314f] bg-[#131d33] text-slate-300 hover:border-[#354c78] hover:text-slate-100"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          <label
            htmlFor="system-prompt-textarea"
            className="mb-1.5 block text-xs font-medium text-slate-300"
          >
            Özel Talimat
          </label>
          <textarea
            id="system-prompt-textarea"
            rows={5}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Örn: Yanıtlarını her zaman Türkçe ver, kod örneklerinde TypeScript kullan ve kısa özet ekle..."
            className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-[#243454] px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-[#16213a] hover:text-slate-100"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft.trim());
              onClose();
            }}
            className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
          >
            Uygula
          </button>
        </div>
      </div>
    </div>
  );
}

export function SystemPromptModal({
  open,
  value,
  onSave,
  onClose,
}: SystemPromptModalProps) {
  if (!open) return null;
  return (
    <SystemPromptModalDialog
      initialValue={value}
      onSave={onSave}
      onClose={onClose}
    />
  );
}
