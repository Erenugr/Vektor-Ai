"use client";

import { useEffect, useRef, useState } from "react";
import {
  CaretDown,
  Check,
  Clock,
  Cpu,
  Lightning,
  Sparkle,
} from "@phosphor-icons/react";
import {
  AI_MODELS,
  PROVIDER_META,
  getSelectableModelConfig,
} from "@/lib/ai/models";
import { cn } from "@/lib/utils";
import type { AIProviderId } from "@/types/chat";

interface ModelSelectorProps {
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
  disabled?: boolean;
}

const PROVIDER_ORDER: AIProviderId[] = ["google", "groq", "openrouter"];

function ProviderIcon({ provider }: { provider: AIProviderId }) {
  if (provider === "google") {
    return <Sparkle size={14} weight="fill" className="text-sky-400" aria-hidden="true" />;
  }
  if (provider === "groq") {
    return <Lightning size={14} weight="fill" className="text-emerald-400" aria-hidden="true" />;
  }
  return <Cpu size={14} weight="fill" className="text-violet-400" aria-hidden="true" />;
}

export function ModelSelector({
  selectedModelId,
  onSelectModel,
  disabled = false,
}: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const activeModel = getSelectableModelConfig(selectedModelId);
  const activeProvider = PROVIDER_META[activeModel.provider];

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Aktif model: ${activeModel.name}`}
        className={cn(
          "flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#22314f] bg-[#11192b] px-3 py-1.5 text-left transition-colors hover:border-[#324873] hover:bg-[#152036] disabled:cursor-not-allowed disabled:opacity-60",
          open && "border-sky-400/60 bg-[#152036]"
        )}
      >
        <span
          className={cn("h-2 w-2 shrink-0 rounded-full", activeProvider.dotClass)}
          aria-hidden="true"
        />
        <span className="max-w-[140px] truncate text-sm font-medium text-slate-100 sm:max-w-[210px]">
          {activeModel.name}
        </span>
        <span
          className={cn(
            "hidden rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium sm:inline-flex",
            activeProvider.badgeClass
          )}
        >
          {activeProvider.shortLabel}
        </span>
        <CaretDown
          size={14}
          aria-hidden="true"
          className={cn(
            "text-slate-400 transition-transform duration-150",
            open && "rotate-180 text-slate-200"
          )}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Yapay zekâ modeli seç"
          className="absolute top-full left-0 z-50 mt-2 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#243454] bg-[#0e1628] shadow-2xl shadow-black/60 sm:w-[390px]"
        >
          <div className="border-b border-[#1c2842] bg-[#0b1120] px-4 py-2.5">
            <p className="text-xs font-semibold text-slate-200">
              Vektor AI Model Ailesi
            </p>
            <p className="text-[11px] text-slate-400">
              Sohbet sırasında istediğin zaman Vektor modelini değiştirebilirsin.
            </p>
          </div>

          <div className="max-h-[70vh] overflow-y-auto p-2 space-y-3">
            {PROVIDER_ORDER.map((providerId) => {
              const meta = PROVIDER_META[providerId];
              const groupModels = AI_MODELS.filter(
                (m) => m.provider === providerId
              );

              return (
                <div key={providerId}>
                  <div className="mb-1 flex items-center justify-between px-2.5 py-1">
                    <div className="flex items-center gap-1.5">
                      <ProviderIcon provider={providerId} />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                        {meta.label}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500">
                      {meta.description}
                    </span>
                  </div>

                  <div className="space-y-1">
                    {groupModels.map((model) => {
                      const isComingSoon = Boolean(model.comingSoon);
                      const isSelected = !isComingSoon && model.id === activeModel.id;
                      return (
                        <button
                          key={model.id}
                          type="button"
                          role="option"
                          disabled={isComingSoon}
                          aria-disabled={isComingSoon}
                          aria-selected={isSelected}
                          onClick={() => {
                            if (isComingSoon) return;
                            onSelectModel(model.id);
                            setOpen(false);
                          }}
                          className={cn(
                            "flex w-full items-start justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                            isComingSoon
                              ? "cursor-not-allowed border border-dashed border-[#233252] bg-[#0b1222]/75 opacity-60"
                              : isSelected
                                ? "cursor-pointer border border-sky-500/35 bg-[#16233d]"
                                : "cursor-pointer border border-transparent hover:bg-[#141e35]"
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  "text-sm font-medium",
                                  isComingSoon ? "text-slate-400" : "text-slate-100"
                                )}
                              >
                                {model.name}
                              </span>
                              <span
                                className={cn(
                                  "rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium",
                                  isComingSoon
                                    ? "border-amber-500/35 bg-amber-500/12 text-amber-300"
                                    : meta.badgeClass
                                )}
                              >
                                {isComingSoon ? "Yakında Geliyor" : model.badge}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {model.contextWindow}
                              </span>
                              {model.supportsVision && (
                                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[9px] text-sky-300">
                                  Görsel/PDF
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-slate-400">
                              {model.tagline}
                            </p>
                          </div>

                          <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                            {isComingSoon ? (
                              <Clock
                                size={15}
                                className="text-amber-400/80"
                                aria-hidden="true"
                              />
                            ) : (
                              isSelected && (
                                <Check
                                  size={16}
                                  weight="bold"
                                  className="text-emerald-400"
                                  aria-hidden="true"
                                />
                              )
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
