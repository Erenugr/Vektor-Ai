"use client";

import { useEffect, useRef, useState } from "react";
import type { FileUIPart, UIMessage } from "ai";
import {
  ArrowClockwise,
  Brain,
  CaretDown,
  Check,
  Code,
  Copy,
  FileCode,
  FilePdf,
  Lightning,
  PaperPlaneTilt,
  PencilSimple,
  Sparkle,
  Strategy,
  User,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import { MarkdownRenderer } from "@/components/chat/markdown-renderer";
import { getModelConfig, PROVIDER_META } from "@/lib/ai/models";
import { cn } from "@/lib/utils";

interface StarterPrompt {
  title: string;
  subtitle: string;
  prompt: string;
  recommendedModelId: string;
  icon: "code" | "lightning" | "sparkle" | "strategy";
}

const STARTER_PROMPTS: StarterPrompt[] = [
  {
    title: "Next.js & TypeScript Kodu",
    subtitle: "Vektor Ultra ile temiz ve ölçeklenebilir mimari",
    prompt:
      "Next.js App Router için hız sınırlamalı, Zod doğrulamalı temiz bir API route örneği yazar mısın?",
    recommendedModelId: "or-nemotron-3.5-lightning",
    icon: "code",
  },
  {
    title: "Ultra Hızlı Teknik Özet",
    subtitle: "Vektor Pulse ile milisaniyeler içinde yanıt",
    prompt:
      "PostgreSQL'de Row Level Security (RLS) nasıl çalışır? Gerçek bir multi-tenant uygulama için 5 maddede özetle.",
    recommendedModelId: "groq-qwen3.8-27b",
    icon: "lightning",
  },
  {
    title: "Ürün & Büyüme Stratejisi",
    subtitle: "Vektor Flash ile kapsamlı Türkçe analiz",
    prompt:
      "Türkiye pazarında bir yapay zekâ SaaS ürünü için ilk 1000 kullanıcıyı kazanma stratejisini haftalık plan halinde çıkar.",
    recommendedModelId: "gemini-3.1-flash-lite",
    icon: "strategy",
  },
  {
    title: "Karmaşık Hata Ayıklama",
    subtitle: "Vektor Pro ile derin akıl yürütme ve kök neden tespiti",
    prompt:
      "React 19 uygulamasında streaming yanıt gelirken oluşan gereksiz re-render ve scroll atlama sorunlarını nasıl çözerim?",
    recommendedModelId: "gemini-3-flash-preview",
    icon: "sparkle",
  },
];

function StarterIcon({ type }: { type: StarterPrompt["icon"] }) {
  switch (type) {
    case "code":
      return <Code size={18} className="text-violet-400" aria-hidden="true" />;
    case "lightning":
      return <Lightning size={18} className="text-emerald-400" aria-hidden="true" />;
    case "strategy":
      return <Strategy size={18} className="text-sky-400" aria-hidden="true" />;
    case "sparkle":
      return <Sparkle size={18} className="text-amber-400" aria-hidden="true" />;
  }
}

function getMessageText(message: UIMessage): string {
  return message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("");
}

function getMessageReasoning(message: UIMessage): string {
  return message.parts
    .filter(
      (p): p is { type: "reasoning"; text: string } => p.type === "reasoning"
    )
    .map((p) => p.text)
    .join("\n")
    .trim();
}

function getMessageFiles(message: UIMessage): FileUIPart[] {
  return message.parts.filter((p): p is FileUIPart => p.type === "file");
}

function ReasoningBlock({
  reasoning,
  isStreaming,
}: {
  reasoning: string;
  isStreaming: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  if (!reasoning) return null;

  return (
    <div className="mb-3 overflow-hidden rounded-xl border border-[#22314f] bg-[#0c1324]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-xs text-slate-300 transition-colors hover:bg-[#111b31]"
      >
        <span className="flex items-center gap-2 font-medium">
          <Brain
            size={15}
            className={cn("text-sky-400", isStreaming && "animate-pulse")}
            aria-hidden="true"
          />
          <span>
            {isStreaming ? "Düşünme süreci devam ediyor..." : "Düşünme süreci"}
          </span>
        </span>
        <CaretDown
          size={14}
          aria-hidden="true"
          className={cn(
            "text-slate-400 transition-transform",
            expanded && "rotate-180"
          )}
        />
      </button>
      {expanded && (
        <div className="border-t border-[#1c2842] px-3.5 py-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-400">
          {reasoning}
        </div>
      )}
    </div>
  );
}

interface MessageListProps {
  messages: UIMessage[];
  status: "submitted" | "streaming" | "ready" | "error";
  errorMessage: string | null;
  activeModelId: string;
  messageModels: Record<string, string>;
  onSelectStarter: (prompt: string, recommendedModelId: string) => void;
  onRegenerate: () => void;
  onEditMessage: (messageIndex: number, newText: string) => void;
  onClearError: () => void;
}

export function MessageList({
  messages,
  status,
  errorMessage,
  activeModelId,
  messageModels,
  onSelectStarter,
  onRegenerate,
  onEditMessage,
  onClearError,
}: MessageListProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const shouldStickToBottomRef = useRef(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    name: string;
  } | null>(null);

  const isBusy = status === "submitted" || status === "streaming";

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldStickToBottomRef.current = distanceFromBottom < 120;
  }

  useEffect(() => {
    if (shouldStickToBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, status]);

  useEffect(() => {
    if (!lightboxImage) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setLightboxImage(null);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [lightboxImage]);

  async function handleCopyMessage(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center overflow-y-auto px-4 py-8">
        <div className="my-auto w-full max-w-3xl">
          <div className="mb-8 flex flex-col items-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#243557] bg-[#0f172a] shadow-lg shadow-sky-500/10">
              <VektorLogo size={38} />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
              Vektor AI Çalışma Alanı
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
              Vektor Core, Vektor Turbo ve Vektor Apex dil modellerini tek
              sohbette kullan. Görsel/PDF/kod yükle,{" "}
              <code className="rounded bg-[#131d33] px-1.5 py-0.5 font-mono text-xs text-sky-300">
                /
              </code>{" "}
              komutlarını kullan veya{" "}
              <kbd className="rounded border border-[#253659] bg-[#11192c] px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                Ctrl+K
              </kbd>{" "}
              ile anında ara.
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {(["google", "groq", "openrouter"] as const).map((provider) => {
                const meta = PROVIDER_META[provider];
                return (
                  <span
                    key={provider}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                      meta.badgeClass
                    )}
                  >
                    <span
                      className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)}
                      aria-hidden="true"
                    />
                    {meta.label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {STARTER_PROMPTS.map((item) => {
              const recModel = getModelConfig(item.recommendedModelId);
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() =>
                    onSelectStarter(item.prompt, item.recommendedModelId)
                  }
                  className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[#1e2c48] bg-[#0f1728]/90 p-4 text-left transition-colors hover:border-[#324a78] hover:bg-[#131e35]"
                >
                  <div>
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243454] bg-[#0b1120]">
                        <StarterIcon type={item.icon} />
                      </div>
                      <span className="rounded-md border border-[#22314f] bg-[#0b1120] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                        {recModel.name}
                      </span>
                    </div>
                    <h2 className="text-sm font-semibold text-slate-100 group-hover:text-white">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const lastAssistantIndex = [...messages]
    .map((m, idx) => (m.role === "assistant" ? idx : -1))
    .filter((i) => i >= 0)
    .pop();

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-y-auto px-4 py-6"
    >
      <div className="mx-auto max-w-3xl space-y-6">
        {messages.map((message, index) => {
          const isUser = message.role === "user";
          const text = getMessageText(message);
          const reasoning = getMessageReasoning(message);
          const files = getMessageFiles(message);
          const isLastAssistant = index === lastAssistantIndex;
          const isCurrentlyStreamingThis =
            isLastAssistant && status === "streaming";
          const modelId = messageModels[message.id] ?? activeModelId;
          const model = getModelConfig(modelId);
          const providerMeta = PROVIDER_META[model.provider];

          if (isUser) {
            const isEditingThis = editingIndex === index;

            return (
              <div key={message.id} className="group flex justify-end">
                <div className="flex max-w-[90%] items-start gap-3 sm:max-w-[82%]">
                  <div className="flex flex-col items-end">
                    {isEditingThis ? (
                      <div className="w-[300px] max-w-[75vw] rounded-2xl border border-sky-400/60 bg-[#121e36] p-3 sm:w-[480px]">
                        <textarea
                          rows={3}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          autoFocus
                          aria-label="Mesajı düzenle"
                          className="w-full resize-none rounded-lg border border-[#26385b] bg-[#090d16] p-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                        />
                        <div className="mt-2 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingIndex(null)}
                            className="cursor-pointer rounded-lg border border-[#243454] px-3 py-1 text-xs text-slate-300 transition-colors hover:bg-[#1a2742]"
                          >
                            Vazgeç
                          </button>
                          <button
                            type="button"
                            disabled={!editDraft.trim()}
                            onClick={() => {
                              const next = editDraft.trim();
                              setEditingIndex(null);
                              if (next) onEditMessage(index, next);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
                          >
                            <PaperPlaneTilt
                              size={12}
                              weight="fill"
                              aria-hidden="true"
                            />
                            <span>Kaydet ve Gönder</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {files.length > 0 && (
                          <div className="mb-2 flex flex-wrap justify-end gap-2">
                            {files.map((file, fIdx) => {
                              const isImg =
                                file.mediaType.startsWith("image/") &&
                                Boolean(file.url);
                              if (isImg) {
                                return (
                                  <button
                                    key={`${message.id}-f-${fIdx}`}
                                    type="button"
                                    onClick={() =>
                                      setLightboxImage({
                                        url: file.url,
                                        name: file.filename ?? "Görsel",
                                      })
                                    }
                                    className="cursor-pointer overflow-hidden rounded-xl border border-[#2b4068] bg-[#0e1628] transition-colors hover:border-sky-400"
                                    aria-label={`${file.filename ?? "Görsel"} önizlemesini büyüt`}
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={file.url}
                                      alt={file.filename ?? "Ekli görsel"}
                                      className="max-h-40 max-w-[220px] object-cover"
                                    />
                                  </button>
                                );
                              }

                              const isPdf = file.mediaType === "application/pdf";
                              return (
                                <div
                                  key={`${message.id}-f-${fIdx}`}
                                  className="inline-flex items-center gap-2 rounded-xl border border-[#253659] bg-[#111b30] px-3 py-1.5 text-xs text-slate-200"
                                >
                                  {isPdf ? (
                                    <FilePdf
                                      size={15}
                                      className="text-rose-400"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <FileCode
                                      size={15}
                                      className="text-sky-400"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="max-w-[180px] truncate font-mono text-[11px]">
                                    {file.filename ?? file.mediaType}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {text && (
                          <div className="rounded-2xl rounded-tr-sm border border-[#273a60] bg-[#15223c] px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-slate-100">
                            {text}
                          </div>
                        )}

                        {!isBusy && text && (
                          <div className="mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingIndex(index);
                                setEditDraft(text);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 transition-colors hover:bg-[#141f36] hover:text-slate-100"
                            >
                              <PencilSimple size={12} aria-hidden="true" />
                              <span>Düzenle</span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#283a5e] bg-[#131e35] text-slate-300"
                    aria-hidden="true"
                  >
                    <User size={16} />
                  </div>
                </div>
              </div>
            );
          }

          return (
            <article key={message.id} className="flex items-start gap-3">
              <div className="mt-0.5 shrink-0">
                <VektorLogo size={30} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Vektor AI
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium",
                      providerMeta.badgeClass
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        providerMeta.dotClass
                      )}
                      aria-hidden="true"
                    />
                    {model.name}
                  </span>
                </div>

                <div className="rounded-2xl rounded-tl-sm border border-[#1d2a45] bg-[#0e1628]/85 px-4 py-3.5">
                  <ReasoningBlock
                    reasoning={reasoning}
                    isStreaming={isCurrentlyStreamingThis && !text}
                  />

                  {text ? (
                    <MarkdownRenderer content={text} />
                  ) : isCurrentlyStreamingThis ? (
                    <div className="flex items-center gap-2 py-1 text-xs text-slate-400">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                      <span>Yanıt oluşturuluyor...</span>
                    </div>
                  ) : null}
                </div>

                {!isCurrentlyStreamingThis && text && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyMessage(message.id, text)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-400 transition-colors hover:bg-[#141f36] hover:text-slate-100"
                    >
                      {copiedId === message.id ? (
                        <>
                          <Check
                            size={13}
                            className="text-emerald-400"
                            aria-hidden="true"
                          />
                          <span className="text-emerald-300">Kopyalandı</span>
                        </>
                      ) : (
                        <>
                          <Copy size={13} aria-hidden="true" />
                          <span>Kopyala</span>
                        </>
                      )}
                    </button>

                    {isLastAssistant && !isBusy && (
                      <button
                        type="button"
                        onClick={onRegenerate}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-400 transition-colors hover:bg-[#141f36] hover:text-slate-100"
                      >
                        <ArrowClockwise size={13} aria-hidden="true" />
                        <span>Yeniden Üret</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          );
        })}

        {status === "submitted" && (
          <div className="flex items-start gap-3">
            <VektorLogo size={30} />
            <div className="flex items-center gap-2.5 rounded-2xl border border-[#1d2a45] bg-[#0e1628] px-4 py-3 text-xs text-slate-300">
              <span className="h-2 w-2 animate-ping rounded-full bg-sky-400" />
              <span>Model bağlanıyor...</span>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs leading-relaxed text-red-200"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <WarningCircle
                size={18}
                className="mt-0.5 shrink-0 text-red-400"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-500/25 px-2.5 py-1 text-[11px] font-semibold text-red-50 transition-colors hover:bg-red-500/40"
                >
                  <ArrowClockwise size={12} weight="bold" aria-hidden="true" />
                  <span>Tekrar Dene</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClearError}
                className="cursor-pointer rounded-lg border border-red-400/30 px-2.5 py-1 text-[11px] font-medium text-red-100 transition-colors hover:bg-red-500/20"
              >
                Kapat
              </button>
            </div>
          </div>
        )}

        <div ref={bottomRef} className="h-2" />
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.name}
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-[92vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Önizlemeyi kapat"
              className="absolute -top-10 right-0 cursor-pointer rounded-lg bg-[#162138] p-1.5 text-slate-200 hover:bg-[#223254]"
            >
              <X size={18} aria-hidden="true" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="max-h-[82vh] max-w-[90vw] rounded-2xl border border-[#2a3f66] object-contain shadow-2xl"
            />
            <p className="mt-2 text-center font-mono text-xs text-slate-400">
              {lightboxImage.name}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
