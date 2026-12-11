"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  BookBookmark,
  FileCode,
  FilePdf,
  Globe,
  Paperclip,
  PaperPlaneTilt,
  SlidersHorizontal,
  Sparkle,
  Stop,
  X,
} from "@phosphor-icons/react";
import {
  ACCEPTED_FILE_INPUT,
  MAX_ATTACHMENTS_PER_MESSAGE,
  formatBytes,
} from "@/lib/files/attachments";
import type { WebSearchMode } from "@/lib/search/web-search";
import { cn } from "@/lib/utils";
import type { PendingAttachment, PromptTemplate } from "@/types/chat";

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isStreaming: boolean;
  hasSystemPrompt: boolean;
  onOpenSystemPrompt: () => void;
  onOpenPromptLibrary: () => void;
  activeModelName: string;
  activeModelSupportsVision: boolean;
  attachments: PendingAttachment[];
  onAddFiles: (files: File[]) => void;
  onRemoveAttachment: (id: string) => void;
  prompts: PromptTemplate[];
  onPickPrompt: (template: PromptTemplate) => void;
  webSearchMode: WebSearchMode;
  onCycleWebSearchMode: () => void;
}

export function Composer({
  value,
  onChange,
  onSubmit,
  onStop,
  isStreaming,
  hasSystemPrompt,
  onOpenSystemPrompt,
  onOpenPromptLibrary,
  activeModelName,
  activeModelSupportsVision,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  prompts,
  onPickPrompt,
  webSearchMode,
  onCycleWebSearchMode,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissedFor, setSlashDismissedFor] = useState<string | null>(
    null
  );

  const slashQuery = useMemo(() => {
    const trimmed = value.trimStart();
    if (!trimmed.startsWith("/")) return null;
    if (trimmed.includes(" ") || trimmed.includes("\n")) return null;
    return trimmed.toLowerCase();
  }, [value]);

  const slashMatches = useMemo(() => {
    if (slashQuery === null || slashDismissedFor === value) return [];
    const term = slashQuery.slice(1);
    return prompts
      .filter((p) => {
        if (!term) return true;
        return (
          p.command.toLowerCase().includes(term) ||
          p.title.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term)
        );
      })
      .slice(0, 6);
  }, [prompts, slashQuery, slashDismissedFor, value]);

  const isSlashMenuOpen = slashMatches.length > 0;
  const safeSlashIndex = isSlashMenuOpen
    ? Math.min(slashIndex, slashMatches.length - 1)
    : 0;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const hasBinaryMedia = attachments.some(
    (a) => a.kind === "image" || a.kind === "pdf"
  );
  const canSend =
    (value.trim().length > 0 || attachments.length > 0) && !isStreaming;

  function applySlashSelection(template: PromptTemplate) {
    onPickPrompt(template);
    setSlashIndex(0);
    setSlashDismissedFor(null);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSend) return;
    onSubmit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (isSlashMenuOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIndex((prev) => (prev + 1) % slashMatches.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIndex(
          (prev) => (prev - 1 + slashMatches.length) % slashMatches.length
        );
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        const selected = slashMatches[safeSlashIndex];
        if (selected) applySlashSelection(selected);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashDismissedFor(value);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!canSend) return;
      onSubmit();
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (fileList && fileList.length > 0) {
      onAddFiles(Array.from(fileList));
    }
    e.target.value = "";
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      onAddFiles(pastedFiles);
    }
  }

  return (
    <div className="shrink-0 border-t border-[#18233a] bg-[#090d16]/95 px-4 pt-3 pb-4 backdrop-blur-md">
      <form onSubmit={handleFormSubmit} className="relative mx-auto max-w-3xl">
        {/* Inline / Slash Command Autocomplete */}
        {isSlashMenuOpen && (
          <div
            role="listbox"
            aria-label="Hızlı prompt komutları"
            className="absolute right-0 bottom-full left-0 z-40 mb-2 overflow-hidden rounded-2xl border border-[#26385b] bg-[#0d1527] shadow-2xl shadow-black/70"
          >
            <div className="flex items-center justify-between border-b border-[#1c2842] bg-[#0a101f] px-3.5 py-2 text-[11px] text-slate-400">
              <span>Hızlı Komutlar</span>
              <span className="font-mono text-[10px] text-slate-500">
                ↑↓ · Enter / Tab
              </span>
            </div>
            <div className="p-1.5 space-y-0.5">
              {slashMatches.map((item, idx) => {
                const active = idx === safeSlashIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setSlashIndex(idx)}
                    onClick={() => applySlashSelection(item)}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors",
                      active
                        ? "bg-[#172542] text-white"
                        : "text-slate-300 hover:bg-[#131e36]"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-sky-300">
                          {item.command}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-100">
                          {item.title}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">
                        {item.description}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md border border-[#243557] bg-[#0b1222] px-1.5 py-0.5 text-[10px] text-slate-400">
                      {item.category}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-[#243454] bg-[#0e1628] p-2 transition-colors focus-within:border-sky-400/65">
          {/* Attachment Previews */}
          {attachments.length > 0 && (
            <div className="mb-2 space-y-2 border-b border-[#1b2740] px-1.5 pt-1 pb-2.5">
              <div className="flex flex-wrap gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="group relative flex items-center gap-2 rounded-xl border border-[#253659] bg-[#131e35] pr-2 pl-2 py-1.5"
                  >
                    {att.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={att.dataUrl}
                        alt={att.filename}
                        className="h-9 w-9 rounded-lg object-cover border border-[#2c4068]"
                      />
                    ) : att.kind === "pdf" ? (
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/12 text-rose-300">
                        <FilePdf size={18} aria-hidden="true" />
                      </div>
                    ) : (
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/12 text-sky-300">
                        <FileCode size={18} aria-hidden="true" />
                      </div>
                    )}

                    <div className="max-w-[140px] min-w-0">
                      <p className="truncate text-xs font-medium text-slate-100">
                        {att.filename}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {formatBytes(att.size)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(att.id)}
                      aria-label={`${att.filename} dosyasını kaldır`}
                      className="ml-1 cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-red-500/20 hover:text-red-200"
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              {hasBinaryMedia && !activeModelSupportsVision && (
                <div className="flex items-center gap-1.5 text-[11px] text-sky-300">
                  <Sparkle size={13} weight="fill" aria-hidden="true" />
                  <span>
                    Görsel/PDF analizi için gönderimde otomatik olarak{" "}
                    <strong>Vektor Flash</strong> kullanılacak.
                  </span>
                </div>
              )}
            </div>
          )}

          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => {
              setSlashDismissedFor(null);
              onChange(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={`${activeModelName} ile sohbet et... (/ komutlar, görsel yapıştır veya dosya ekle)`}
            aria-label="Mesajını yaz"
            className="max-h-[200px] min-h-[44px] w-full resize-none bg-transparent px-3 py-2 text-[15px] leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_INPUT}
            onChange={handleFileChange}
            className="hidden"
            aria-hidden="true"
          />

          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1.5 pb-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isStreaming}
                onClick={onCycleWebSearchMode}
                title={
                  webSearchMode === "on"
                    ? "Canlı Web Araması: Her mesajda zorunlu açık (değiştirmek için tıkla)"
                    : webSearchMode === "auto"
                      ? "Canlı Web Araması: Akıllı Otomatik — güncel sorularda internette araştırır (değiştirmek için tıkla)"
                      : "Canlı Web Araması: Kapalı (açmak için tıkla)"
                }
                aria-label="Canlı web arama modunu değiştir"
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                  webSearchMode === "on"
                    ? "border-emerald-400/55 bg-emerald-500/18 text-emerald-200"
                    : webSearchMode === "auto"
                      ? "border-sky-400/45 bg-sky-500/12 text-sky-200 hover:border-sky-400/70"
                      : "border-[#21304d] bg-[#131d33] text-slate-400 hover:border-[#324873] hover:text-slate-200"
                )}
              >
                <Globe
                  size={14}
                  weight={webSearchMode === "off" ? "regular" : "duotone"}
                  aria-hidden="true"
                />
                <span>
                  {webSearchMode === "on"
                    ? "Web'de Ara: Açık"
                    : webSearchMode === "auto"
                      ? "Web: Otomatik"
                      : "Web: Kapalı"}
                </span>
              </button>

              <button
                type="button"
                disabled={
                  isStreaming ||
                  attachments.length >= MAX_ATTACHMENTS_PER_MESSAGE
                }
                onClick={() => fileInputRef.current?.click()}
                title="Görsel, PDF veya kod dosyası ekle"
                aria-label="Dosya veya görsel ekle"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#21304d] bg-[#131d33] px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/45 hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Paperclip size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Dosya Ekle</span>
              </button>

              <button
                type="button"
                onClick={onOpenPromptLibrary}
                title="Prompt Kütüphanesi (/)"
                aria-label="Prompt kütüphanesini aç"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#21304d] bg-[#131d33] px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:border-emerald-500/45 hover:text-emerald-200"
              >
                <BookBookmark size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Şablonlar</span>
              </button>

              <button
                type="button"
                onClick={onOpenSystemPrompt}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                  hasSystemPrompt
                    ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-300"
                    : "border-[#21304d] bg-[#131d33] text-slate-400 hover:border-[#324873] hover:text-slate-200"
                )}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                <span>
                  {hasSystemPrompt ? "Sistem Komutu Aktif" : "Sistem Komutu"}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
                Enter ↵
              </span>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Yanıt üretimini durdur"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-red-500/90 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500"
                >
                  <Stop size={15} weight="fill" aria-hidden="true" />
                  <span>Durdur</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Mesajı gönder"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-[#1a2640] disabled:text-slate-500"
                >
                  <PaperPlaneTilt size={15} weight="fill" aria-hidden="true" />
                  <span>Gönder</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-2 text-center text-[11px] text-slate-500">
          Vektor AI yanıtları hata içerebilir; kritik teknik kararları doğrulamayı unutma.
        </p>
      </form>
    </div>
  );
}
