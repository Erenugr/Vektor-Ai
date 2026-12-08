"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  BookBookmark,
  MagnifyingGlass,
  Plus,
  Sparkle,
  Trash,
  X,
} from "@phosphor-icons/react";
import {
  PROMPT_CATEGORIES,
  normalizeCommand,
} from "@/lib/prompts/library";
import { cn, createClientId } from "@/lib/utils";
import type { PromptCategory, PromptTemplate } from "@/types/chat";

interface PromptLibraryModalProps {
  open: boolean;
  prompts: PromptTemplate[];
  onUsePrompt: (template: PromptTemplate) => void;
  onAddCustomPrompt: (template: PromptTemplate) => void;
  onDeleteCustomPrompt: (id: string) => void;
  onClose: () => void;
}

type CategoryFilter = "Tümü" | "Kişisel" | PromptCategory;

function PromptLibraryDialog({
  prompts,
  onUsePrompt,
  onAddCustomPrompt,
  onDeleteCustomPrompt,
  onClose,
}: Omit<PromptLibraryModalProps, "open">) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("Tümü");
  const [creating, setCreating] = useState(false);

  const [newCommand, setNewCommand] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<PromptCategory>("Kodlama");
  const [newDesc, setNewDesc] = useState("");
  const [newContent, setNewContent] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prompts.filter((p) => {
      if (category === "Kişisel" && !p.isCustom) return false;
      if (
        category !== "Tümü" &&
        category !== "Kişisel" &&
        p.category !== category
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.command.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q)
      );
    });
  }, [prompts, search, category]);

  function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!newTitle.trim() || !newContent.trim()) {
      setFormError("Başlık ve prompt içeriği zorunludur.");
      return;
    }

    const command = normalizeCommand(newCommand || newTitle);
    const created: PromptTemplate = {
      id: createClientId(),
      command,
      title: newTitle.trim(),
      description:
        newDesc.trim() || "Kişisel kayıtlı hızlı komut şablonu",
      category: newCategory,
      content: newContent.trim(),
      isCustom: true,
    };

    onAddCustomPrompt(created);
    setNewCommand("");
    setNewTitle("");
    setNewDesc("");
    setNewContent("");
    setCreating(false);
    setCategory("Kişisel");
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-library-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#243454] bg-[#0d1527] shadow-2xl shadow-black/65"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#1c2842] bg-[#0a101f] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-400">
              <BookBookmark size={18} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="prompt-library-title"
                className="text-base font-semibold text-slate-100"
              >
                Prompt Kütüphanesi &amp; Hızlı Komutlar
              </h2>
              <p className="text-xs text-slate-400">
                Sohbet kutusunda{" "}
                <code className="rounded bg-[#162138] px-1 py-0.5 font-mono text-[11px] text-sky-300">
                  /
                </code>{" "}
                yazarak bu şablonlara anında erişebilirsin.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCreating((prev) => !prev);
                setFormError(null);
              }}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors",
                creating
                  ? "border border-[#2b3f66] bg-[#16223c] text-slate-200"
                  : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              )}
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
              <span>{creating ? "Listeye Dön" : "Yeni Şablon"}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Prompt kütüphanesini kapat"
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#192540] hover:text-slate-100"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {creating ? (
          <form
            onSubmit={handleCreateSubmit}
            className="flex-1 space-y-4 overflow-y-auto p-5"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="prompt-title"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Şablon Başlığı
                </label>
                <input
                  id="prompt-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Örn: API Güvenlik Kontrolü"
                  className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prompt-cmd"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Kısayol Komutu
                </label>
                <input
                  id="prompt-cmd"
                  type="text"
                  value={newCommand}
                  onChange={(e) => setNewCommand(e.target.value)}
                  placeholder="Örn: /guvenlik"
                  className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 font-mono text-sm text-sky-300 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="prompt-category"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Kategori
                </label>
                <select
                  id="prompt-category"
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(e.target.value as PromptCategory)
                  }
                  className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                >
                  {PROMPT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="prompt-desc"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Kısa Açıklama (Opsiyonel)
                </label>
                <input
                  id="prompt-desc"
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Bu şablon ne işe yarar?"
                  className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="prompt-content"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Prompt İçeriği
              </label>
              <textarea
                id="prompt-content"
                rows={5}
                required
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Sohbet kutusuna eklenecek şablon metnini yaz..."
                className="w-full resize-none rounded-xl border border-[#243454] bg-[#090d16] p-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            {formError && (
              <p role="alert" className="text-xs text-red-300">
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="cursor-pointer rounded-xl border border-[#243454] px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-[#16213a]"
              >
                İptal
              </button>
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                Şablonu Kaydet
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Search & Categories */}
            <div className="space-y-3 border-b border-[#1c2842] px-5 py-3.5">
              <div className="relative">
                <MagnifyingGlass
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Komut veya başlık ara (örn. /kod-incele, sql, özet)..."
                  aria-label="Prompt şablonlarında ara"
                  className="w-full rounded-xl border border-[#22314f] bg-[#090d16] py-2 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  ["Tümü", ...PROMPT_CATEGORIES, "Kişisel"] as CategoryFilter[]
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={cn(
                      "cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                      category === cat
                        ? "border-sky-500/45 bg-sky-500/15 text-sky-200"
                        : "border-[#1f2d4a] bg-[#111a2e] text-slate-400 hover:border-[#314772] hover:text-slate-200"
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Template Grid */}
            <div className="flex-1 overflow-y-auto p-4">
              {filtered.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-slate-300">
                    Eşleşen şablon bulunamadı
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Yeni Şablon butonuyla kendi özel /komut kısayolunu ekleyebilirsin.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {filtered.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-xl border border-[#1f2d4a] bg-[#10192d] p-3.5 transition-colors hover:border-[#314772]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-300">
                            {item.command}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-[#18243f] px-1.5 py-0.5 text-[10px] text-slate-400">
                              {item.category}
                            </span>
                            {item.isCustom && (
                              <button
                                type="button"
                                onClick={() => onDeleteCustomPrompt(item.id)}
                                aria-label={`${item.title} şablonunu sil`}
                                className="cursor-pointer rounded p-1 text-slate-400 transition-colors hover:bg-red-500/15 hover:text-red-300"
                              >
                                <Trash size={13} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>

                        <h3 className="mt-2 text-sm font-semibold text-slate-100">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">
                          {item.description}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-end border-t border-[#1b2740] pt-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            onUsePrompt(item);
                            onClose();
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#182644] px-3 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500 hover:text-slate-950"
                        >
                          <Sparkle size={13} weight="fill" aria-hidden="true" />
                          <span>Sohbete Ekle</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function PromptLibraryModal(props: PromptLibraryModalProps) {
  if (!props.open) return null;
  return (
    <PromptLibraryDialog
      prompts={props.prompts}
      onUsePrompt={props.onUsePrompt}
      onAddCustomPrompt={props.onAddCustomPrompt}
      onDeleteCustomPrompt={props.onDeleteCustomPrompt}
      onClose={props.onClose}
    />
  );
}
