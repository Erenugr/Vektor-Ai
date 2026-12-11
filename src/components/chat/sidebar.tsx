"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookBookmark,
  ChatCircleText,
  Check,
  CloudCheck,
  Code,
  HardDrive,
  ImageSquare,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  ShieldCheck,
  SignIn,
  SignOut,
  Trash,
  UserCircle,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import { getModelConfig, PROVIDER_META } from "@/lib/ai/models";
import {
  cn,
  getDateBucket,
  type DateBucket,
} from "@/lib/utils";
import type { ConversationSummary, UserProfile } from "@/types/chat";

interface SidebarProps {
  conversations: ConversationSummary[];
  activeId: string | null;
  user: UserProfile | null;
  cloudSynced: boolean;
  mobileOpen: boolean;
  promptCount: number;
  chatQuota: { remaining: number; limit: number; unlimited?: boolean } | null;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onOpenPromptLibrary: () => void;
  onSignOut: () => void;
}

const BUCKET_ORDER: DateBucket[] = [
  "Bugün",
  "Dün",
  "Önceki 7 Gün",
  "Daha Eski",
];

export function Sidebar({
  conversations,
  activeId,
  user,
  cloudSynced,
  mobileOpen,
  promptCount,
  chatQuota,
  onCloseMobile,
  onNewChat,
  onSelectChat,
  onDeleteChat,
  onRenameChat,
  onOpenPromptLibrary,
  onSignOut,
}: SidebarProps) {
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  const grouped = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = query
      ? conversations.filter((c) => c.title.toLowerCase().includes(query))
      : conversations;

    const map = new Map<DateBucket, ConversationSummary[]>();
    for (const bucket of BUCKET_ORDER) {
      map.set(bucket, []);
    }

    for (const conv of filtered) {
      const bucket = getDateBucket(conv.updatedAt);
      map.get(bucket)?.push(conv);
    }

    return BUCKET_ORDER.map((bucket) => ({
      bucket,
      items: map.get(bucket) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [conversations, search]);

  function startRename(conv: ConversationSummary) {
    setEditingId(conv.id);
    setEditTitle(conv.title);
  }

  function commitRename(id: string) {
    const cleaned = editTitle.trim();
    if (cleaned) {
      onRenameChat(id, cleaned);
    }
    setEditingId(null);
  }

  const sidebarContent = (
    <aside
      aria-label="Sohbet geçmişi menüsü"
      className="flex h-full w-[280px] flex-col border-r border-[#1c2842] bg-[#0c1220]"
    >
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#19243b] px-4">
        <div className="flex items-center gap-2.5">
          <VektorLogo size={28} />
          <div className="flex items-baseline gap-1.5">
            <span className="text-[15px] font-semibold tracking-tight text-slate-50">
              Vektor AI
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Kenar çubuğunu kapat"
          className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#162138] hover:text-slate-100 lg:hidden"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Primary New Chat CTA + Studio + Prompt Library + Search */}
      <div className="space-y-2 p-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
        >
          <Plus size={17} weight="bold" aria-hidden="true" />
          <span>Yeni Sohbet</span>
        </button>

        <Link
          href="/studio"
          onClick={onCloseMobile}
          className="flex w-full items-center justify-between rounded-xl border border-[#1e2c48] bg-[#10182b] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-emerald-500/45 hover:bg-[#152038] hover:text-white"
        >
          <span className="flex items-center gap-2">
            <ImageSquare
              size={15}
              className="text-emerald-400"
              aria-hidden="true"
            />
            <span>Vektor Vision</span>
          </span>
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
            GÖRSEL
          </span>
        </Link>

        <Link
          href="/youtube"
          onClick={onCloseMobile}
          className="flex w-full items-center justify-between rounded-xl border border-[#1e2c48] bg-[#10182b] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-rose-500/45 hover:bg-[#152038] hover:text-white"
        >
          <span className="flex items-center gap-2">
            <VideoCamera
              size={15}
              className="text-rose-400"
              aria-hidden="true"
            />
            <span>Vektor Video</span>
          </span>
          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
            VIDEO
          </span>
        </Link>

        <Link
          href="/codex"
          onClick={onCloseMobile}
          className="flex w-full items-center justify-between rounded-xl border border-violet-500/30 bg-[#121730] px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-violet-400/60 hover:bg-[#181f3d] hover:text-white"
        >
          <span className="flex items-center gap-2">
            <Code
              size={15}
              className="text-violet-400"
              aria-hidden="true"
            />
            <span>Vektor Codex</span>
          </span>
          <span className="rounded border border-violet-400/35 bg-violet-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-200">
            IDE
          </span>
        </Link>

        {user?.isAdmin && user.adminPath && (
          <Link
            href={user.adminPath}
            onClick={onCloseMobile}
            className="flex w-full items-center justify-between rounded-xl border border-rose-500/40 bg-rose-500/12 px-3 py-2 text-xs font-semibold text-rose-100 transition-colors hover:border-rose-400/70 hover:bg-rose-500/20 hover:text-white"
          >
            <span className="flex items-center gap-2">
              <ShieldCheck
                size={15}
                weight="fill"
                className="text-rose-400"
                aria-hidden="true"
              />
              <span>Yönetim Paneli</span>
            </span>
            <span className="rounded border border-rose-400/35 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-200">
              ADMIN
            </span>
          </Link>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenPromptLibrary();
            onCloseMobile();
          }}
          className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[#1e2c48] bg-[#10182b] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/40 hover:bg-[#152038] hover:text-white"
        >
          <span className="flex items-center gap-2">
            <BookBookmark
              size={15}
              className="text-sky-400"
              aria-hidden="true"
            />
            <span>Prompt Kütüphanesi</span>
          </span>
          <span className="rounded bg-[#1a2742] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            {promptCount}
          </span>
        </button>

        <div className="relative">
          <MagnifyingGlass
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Sohbetlerde ara..."
            aria-label="Sohbetlerde ara"
            className="w-full rounded-xl border border-[#1e2c48] bg-[#090d16] py-2 pr-3 pl-9 text-xs text-slate-200 placeholder:text-slate-500 transition-colors focus:border-sky-400/70 focus:outline-none"
          />
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">
        {grouped.length === 0 ? (
          <div className="mt-8 flex flex-col items-center justify-center px-4 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-[#1f2d4a] bg-[#11192c] text-slate-500">
              <ChatCircleText size={20} aria-hidden="true" />
            </div>
            <p className="text-xs font-medium text-slate-300">
              {search.trim()
                ? "Eşleşen sohbet bulunamadı"
                : "Henüz kayıtlı sohbet yok"}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              {search.trim()
                ? "Farklı bir anahtar kelime deneyebilirsin."
                : "İlk mesajını gönderdiğinde sohbetlerin burada otomatik listelenir."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.map(({ bucket, items }) => (
              <div key={bucket}>
                <div className="mb-1 px-2.5 text-[11px] font-medium tracking-wide text-slate-500">
                  {bucket}
                </div>
                <div className="space-y-0.5">
                  {items.map((conv) => {
                    const isActive = conv.id === activeId;
                    const model = getModelConfig(conv.modelId);
                    const dotClass = PROVIDER_META[model.provider].dotClass;
                    const isEditing = editingId === conv.id;

                    return (
                      <div
                        key={conv.id}
                        className={cn(
                          "group relative flex items-center rounded-xl transition-colors",
                          isActive
                            ? "bg-[#152139] text-slate-50"
                            : "text-slate-300 hover:bg-[#111a2e] hover:text-slate-100"
                        )}
                      >
                        {isEditing ? (
                          <form
                            className="flex w-full items-center gap-1 px-2 py-1.5"
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(conv.id);
                            }}
                          >
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              autoFocus
                              onBlur={() => commitRename(conv.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") setEditingId(null);
                              }}
                              aria-label="Sohbet başlığını düzenle"
                              className="min-w-0 flex-1 rounded-md border border-sky-400/60 bg-[#090d16] px-2 py-1 text-xs text-slate-100 focus:outline-none"
                            />
                            <button
                              type="submit"
                              aria-label="Kaydet"
                              className="cursor-pointer rounded-md p-1 text-emerald-400 hover:bg-[#1c2b48]"
                            >
                              <Check size={14} aria-hidden="true" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectChat(conv.id);
                                onCloseMobile();
                              }}
                              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2.5 py-2 text-left"
                            >
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 shrink-0 rounded-full",
                                  dotClass
                                )}
                                aria-hidden="true"
                              />
                              <span className="truncate text-[13px] font-medium">
                                {conv.title}
                              </span>
                            </button>

                            <div className="flex shrink-0 items-center gap-0.5 pr-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startRename(conv);
                                }}
                                aria-label={`${conv.title} sohbetini yeniden adlandır`}
                                className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-[#1e2d4b] hover:text-slate-100"
                              >
                                <PencilSimple size={13} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteChat(conv.id);
                                }}
                                aria-label={`${conv.title} sohbetini sil`}
                                className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-red-500/15 hover:text-red-300"
                              >
                                <Trash size={13} aria-hidden="true" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer: Quota + Sync Status + Auth Card */}
      <div className="shrink-0 space-y-2 border-t border-[#19243b] bg-[#0a0f1c] p-3">
        <Link
          href="/status"
          onClick={onCloseMobile}
          className="flex items-center justify-between rounded-lg border border-[#1c2842] bg-[#0e1628] px-2.5 py-1.5 text-[11px] transition-colors hover:border-emerald-500/45 hover:bg-[#131e36]"
        >
          <span className="flex items-center gap-1.5 text-slate-300">
            <ShieldCheck
              size={14}
              className="text-emerald-400"
              aria-hidden="true"
            />
            <span>Sistem &amp; Kota</span>
          </span>
          <span className="font-mono text-[10px] text-emerald-300">
            {chatQuota
              ? chatQuota.unlimited
                ? "Sınırsız"
                : `${chatQuota.remaining}/${chatQuota.limit} hak`
              : "Sınırsız"}
          </span>
        </Link>

        <div className="flex items-center justify-between rounded-lg border border-[#1c2842] bg-[#0e1628] px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 text-slate-300">
            {cloudSynced ? (
              <>
                <CloudCheck
                  size={15}
                  className="text-emerald-400"
                  aria-hidden="true"
                />
                <span>Vektor Bulut Aktif</span>
              </>
            ) : (
              <>
                <HardDrive
                  size={15}
                  className="text-sky-400"
                  aria-hidden="true"
                />
                <span>Yerel Kayıt (Tarayıcı)</span>
              </>
            )}
          </div>
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              cloudSynced ? "bg-emerald-400" : "bg-sky-400"
            )}
            aria-hidden="true"
          />
        </div>

        {user ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#1e2c48] bg-[#11192c] px-2.5 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <UserCircle
                size={24}
                className="shrink-0 text-sky-400"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-100">
                  {user.email}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <p className="text-[10px] text-slate-400">Oturum açık</p>
                  {user.plan === "plus" && (
                    <span className="rounded bg-emerald-500/20 px-1 py-0.2 font-mono text-[9px] font-semibold text-emerald-300">
                      PLUS
                    </span>
                  )}
                  {user.plan === "team" && (
                    <span className="rounded bg-violet-500/20 px-1 py-0.2 font-mono text-[9px] font-semibold text-violet-200">
                      TAKIM
                    </span>
                  )}
                  {user.isAdmin && (
                    <span className="rounded bg-rose-500/20 px-1 py-0.2 font-mono text-[9px] font-semibold text-rose-200">
                      ADMIN
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Çıkış yap"
              title="Çıkış yap"
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#1c2946] hover:text-red-300"
            >
              <SignOut size={16} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <Link
            href="/auth"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#243454] bg-[#11192c] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:bg-[#16223b] hover:text-white"
          >
            <SignIn size={15} className="text-sky-400" aria-hidden="true" />
            <span>Giriş Yap / Bulut Senkronizasyonu</span>
          </Link>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden h-full shrink-0 lg:block">{sidebarContent}</div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
