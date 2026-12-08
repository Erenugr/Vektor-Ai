"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookBookmark,
  ChatCircleText,
  Code,
  Cpu,
  DownloadSimple,
  ImageSquare,
  MagnifyingGlass,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkle,
  VideoCamera,
} from "@phosphor-icons/react";
import { AI_MODELS, PROVIDER_META } from "@/lib/ai/models";
import { cn } from "@/lib/utils";
import type { ConversationSummary, PromptTemplate } from "@/types/chat";

interface CommandItem {
  id: string;
  group: "Hızlı Aksiyonlar" | "Modeller" | "Hızlı Komutlar" | "Sohbet Geçmişi";
  label: string;
  sublabel?: string;
  badge?: string;
  disabled?: boolean;
  keywords: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  conversations: ConversationSummary[];
  prompts: PromptTemplate[];
  hasMessages: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onSelectModel: (modelId: string) => void;
  onUsePrompt: (template: PromptTemplate) => void;
  onOpenSystemPrompt: () => void;
  onOpenPromptLibrary: () => void;
  onOpenImageStudio: () => void;
  onOpenYouTubeStudio: () => void;
  onOpenCodex: () => void;
  onOpenStatus: () => void;
  onExportMarkdown: () => void;
  onExportJson: () => void;
}

function CommandPaletteDialog(props: Omit<CommandPaletteProps, "open">) {
  const {
    conversations,
    prompts,
    hasMessages,
    onClose,
    onNewChat,
    onSelectChat,
    onSelectModel,
    onUsePrompt,
    onOpenSystemPrompt,
    onOpenPromptLibrary,
    onOpenImageStudio,
    onOpenYouTubeStudio,
    onOpenCodex,
    onOpenStatus,
    onExportMarkdown,
    onExportJson,
  } = props;

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const allItems = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        id: "act-new",
        group: "Hızlı Aksiyonlar",
        label: "Yeni Sohbet Başlat",
        sublabel: "Mevcut sohbeti temizleyip sıfırdan başla",
        keywords: "yeni sohbet new chat baslat",
        onSelect: onNewChat,
      },
      {
        id: "act-studio",
        group: "Hızlı Aksiyonlar",
        label: "Vektor Vision Stüdyosunu Aç (/studio)",
        sublabel: "Vektor Vision modelleriyle yüksek kaliteli görsel üret",
        badge: "Vision",
        keywords: "gorsel studyo vision image resim ciz vektor",
        onSelect: onOpenImageStudio,
      },
      {
        id: "act-youtube",
        group: "Hızlı Aksiyonlar",
        label: "Vektor Video Stüdyosunu Aç (/youtube)",
        sublabel: "Senaryo, 21 kanca, Vektor Vision görsel, Vektor Voice & MP4 video",
        badge: "Video",
        keywords: "vektor video youtube shorts senaryo kanca hook seslendirme mp4",
        onSelect: onOpenYouTubeStudio,
      },
      {
        id: "act-codex",
        group: "Hızlı Aksiyonlar",
        label: "Vektor Codex Stüdyosu (Vektor Plus)",
        sublabel: "Ayrı yazılım mühendisliği stüdyosu — Vektor Plus planına yükselt",
        badge: "PLUS",
        keywords: "vektor codex plus yazilim kodlama satin al yukselt pro",
        onSelect: onOpenCodex,
      },
      {
        id: "act-status",
        group: "Hızlı Aksiyonlar",
        label: "Sistem & Kota Durumu (/status)",
        sublabel: "Canlı kullanım telemetrisi, gecikme ölçümü ve servis sağlığı",
        badge: "Canlı",
        keywords: "sistem kota status limit kullanim saglik telemetri",
        onSelect: onOpenStatus,
      },
      {
        id: "act-prompts",
        group: "Hızlı Aksiyonlar",
        label: "Prompt Kütüphanesini Aç",
        sublabel: "Hazır ve kişisel /komut şablonlarını yönet",
        keywords: "prompt kutuphane sablon komut",
        onSelect: onOpenPromptLibrary,
      },
      {
        id: "act-role",
        group: "Hızlı Aksiyonlar",
        label: "Asistan Rolü / Sistem Komutu",
        sublabel: "Yapay zekâ davranış kurallarını düzenle",
        keywords: "sistem komutu asistan rolu persona",
        onSelect: onOpenSystemPrompt,
      },
    ];

    if (hasMessages) {
      actions.push(
        {
          id: "act-export-md",
          group: "Hızlı Aksiyonlar",
          label: "Sohbeti Markdown (.md) Olarak İndir",
          sublabel: "Tüm konuşmayı temiz Markdown belgesi olarak kaydet",
          keywords: "indir disa aktar export markdown md",
          onSelect: onExportMarkdown,
        },
        {
          id: "act-export-json",
          group: "Hızlı Aksiyonlar",
          label: "Sohbeti JSON (.json) Olarak İndir",
          sublabel: "Yapısal sohbet yedeği al",
          keywords: "indir disa aktar export json yedek",
          onSelect: onExportJson,
        }
      );
    }

    const modelItems: CommandItem[] = AI_MODELS.map((m) => ({
      id: `model-${m.id}`,
      group: "Modeller",
      label: m.name,
      sublabel: m.tagline,
      badge: m.comingSoon
        ? "Yakında Geliyor"
        : m.supportsVision
          ? `${PROVIDER_META[m.provider].shortLabel} · Görsel`
          : PROVIDER_META[m.provider].shortLabel,
      disabled: Boolean(m.comingSoon),
      keywords: `${m.name} ${m.providerLabel} ${m.category} ${m.badge} model`,
      onSelect: () => {
        if (!m.comingSoon) onSelectModel(m.id);
      },
    }));

    const promptItems: CommandItem[] = prompts.map((p) => ({
      id: `prompt-${p.id}`,
      group: "Hızlı Komutlar",
      label: `${p.command} — ${p.title}`,
      sublabel: p.description,
      badge: p.category,
      keywords: `${p.command} ${p.title} ${p.description} ${p.category}`,
      onSelect: () => onUsePrompt(p),
    }));

    const convItems: CommandItem[] = conversations.slice(0, 20).map((c) => ({
      id: `conv-${c.id}`,
      group: "Sohbet Geçmişi",
      label: c.title,
      sublabel: "Kayıtlı sohbete git",
      keywords: `${c.title} sohbet gecmis`,
      onSelect: () => onSelectChat(c.id),
    }));

    return [...actions, ...modelItems, ...promptItems, ...convItems];
  }, [
    conversations,
    prompts,
    hasMessages,
    onNewChat,
    onOpenImageStudio,
    onOpenYouTubeStudio,
    onOpenCodex,
    onOpenStatus,
    onOpenPromptLibrary,
    onOpenSystemPrompt,
    onExportMarkdown,
    onExportJson,
    onSelectModel,
    onUsePrompt,
    onSelectChat,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 18);
    return allItems
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.sublabel?.toLowerCase().includes(q) ?? false) ||
          item.keywords.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [allItems, query]);

  const safeIndex =
    filtered.length === 0 ? 0 : Math.min(selectedIndex, filtered.length - 1);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (filtered.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % filtered.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex(
          (prev) => (prev - 1 + filtered.length) % filtered.length
        );
      } else if (e.key === "Enter") {
        e.preventDefault();
        const active = filtered[safeIndex];
        if (active && !active.disabled) {
          active.onSelect();
          onClose();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [filtered, safeIndex, onClose]);

  function renderIcon(item: CommandItem) {
    if (item.id === "act-new") {
      return <Plus size={15} className="text-emerald-400" aria-hidden="true" />;
    }
    if (item.id === "act-studio") {
      return (
        <ImageSquare size={15} className="text-emerald-400" aria-hidden="true" />
      );
    }
    if (item.id === "act-youtube") {
      return (
        <VideoCamera size={15} className="text-rose-400" aria-hidden="true" />
      );
    }
    if (item.id === "act-codex") {
      return <Code size={15} className="text-violet-400" aria-hidden="true" />;
    }
    if (item.id === "act-status") {
      return (
        <ShieldCheck size={15} className="text-emerald-400" aria-hidden="true" />
      );
    }
    if (item.id === "act-prompts") {
      return (
        <BookBookmark size={15} className="text-emerald-400" aria-hidden="true" />
      );
    }
    if (item.id === "act-role") {
      return (
        <SlidersHorizontal
          size={15}
          className="text-sky-400"
          aria-hidden="true"
        />
      );
    }
    if (item.id.startsWith("act-export")) {
      return (
        <DownloadSimple
          size={15}
          className="text-sky-400"
          aria-hidden="true"
        />
      );
    }
    if (item.group === "Modeller") {
      return <Cpu size={15} className="text-violet-400" aria-hidden="true" />;
    }
    if (item.group === "Hızlı Komutlar") {
      return <Sparkle size={15} className="text-amber-400" aria-hidden="true" />;
    }
    return (
      <ChatCircleText size={15} className="text-slate-400" aria-hidden="true" />
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-[10vh] backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Hızlı komut paleti"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#26385b] bg-[#0d1527] shadow-2xl shadow-black/70"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[#1c2842] bg-[#0a101f] px-4 py-3">
          <MagnifyingGlass
            size={18}
            className="shrink-0 text-sky-400"
            aria-hidden="true"
          />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Model, sohbet, /komut veya aksiyon ara..."
            aria-label="Komut paleti araması"
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="rounded border border-[#263656] bg-[#121c33] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Sonuç bulunamadı.
            </div>
          ) : (
            <div className="space-y-0.5">
              {filtered.map((item, idx) => {
                const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
                const showHeader = item.group !== prevGroup;
                const isActive = idx === safeIndex;

                return (
                  <div key={item.id}>
                    {showHeader && (
                      <div className="px-2.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        {item.group}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(item.disabled)}
                      aria-disabled={Boolean(item.disabled)}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        if (item.disabled) return;
                        item.onSelect();
                        onClose();
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors",
                        item.disabled
                          ? "cursor-not-allowed opacity-55"
                          : isActive
                            ? "cursor-pointer bg-[#172542] text-white"
                            : "cursor-pointer text-slate-300 hover:bg-[#131e36]"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#22314f] bg-[#0b1222]">
                          {renderIcon(item)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-100">
                            {item.label}
                          </p>
                          {item.sublabel && (
                            <p className="truncate text-[11px] text-slate-400">
                              {item.sublabel}
                            </p>
                          )}
                        </div>
                      </div>
                      {item.badge && (
                        <span className="shrink-0 rounded-md border border-[#243557] bg-[#0b1222] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#1a253e] bg-[#0a101f] px-4 py-2 text-[11px] text-slate-500">
          <span>↑↓ gezin · Enter seç</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}

export function CommandPalette(props: CommandPaletteProps) {
  if (!props.open) return null;
  return (
    <CommandPaletteDialog
      conversations={props.conversations}
      prompts={props.prompts}
      hasMessages={props.hasMessages}
      onClose={props.onClose}
      onNewChat={props.onNewChat}
      onSelectChat={props.onSelectChat}
      onSelectModel={props.onSelectModel}
      onUsePrompt={props.onUsePrompt}
      onOpenSystemPrompt={props.onOpenSystemPrompt}
      onOpenPromptLibrary={props.onOpenPromptLibrary}
      onOpenImageStudio={props.onOpenImageStudio}
      onOpenYouTubeStudio={props.onOpenYouTubeStudio}
      onOpenCodex={props.onOpenCodex}
      onOpenStatus={props.onOpenStatus}
      onExportMarkdown={props.onExportMarkdown}
      onExportJson={props.onExportJson}
    />
  );
}
