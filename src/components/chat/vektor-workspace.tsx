"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type FileUIPart, type UIMessage } from "ai";
import {
  Command,
  Database,
  List,
  Plus,
  SlidersHorizontal,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import { CommandPalette } from "@/components/chat/command-palette";
import { Composer } from "@/components/chat/composer";
import { ExportMenu } from "@/components/chat/export-menu";
import { MessageList } from "@/components/chat/message-list";
import { ModelSelector } from "@/components/chat/model-selector";
import { PromptLibraryModal } from "@/components/chat/prompt-library-modal";
import { Sidebar } from "@/components/chat/sidebar";
import { SystemPromptModal } from "@/components/chat/system-prompt-modal";
import {
  DEFAULT_MODEL_ID,
  VISION_FALLBACK_MODEL_ID,
  getModelConfig,
} from "@/lib/ai/models";
import {
  buildJsonExport,
  buildMarkdownExport,
  triggerFileDownload,
} from "@/lib/export/conversation-export";
import { processFilesToAttachments } from "@/lib/files/attachments";
import {
  BUILTIN_PROMPTS,
  loadCustomPrompts,
  saveCustomPrompts,
} from "@/lib/prompts/library";
import {
  loadActiveConversationId,
  loadLocalConversations,
  loadLocalConversationsAsync,
  reconcileCloudWithShadow,
  removeCloudShadowMessages,
  saveActiveConversationId,
  saveCloudShadowMessages,
  saveLocalConversations,
} from "@/lib/storage/local-chats";
import type { WebSearchMode } from "@/lib/search/web-search";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { createClientId, deriveConversationTitle } from "@/lib/utils";
import type {
  ConversationSummary,
  ConversationWithMessages,
  PendingAttachment,
  PromptTemplate,
  StoredAttachment,
  StoredMessage,
  UserProfile,
} from "@/types/chat";

const MAX_PERSISTED_DATA_URL_CHARS = 300_000;

function normalizeClientErrorTR(raw?: string | null): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (
    lower.includes("load failed") ||
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network connection was lost") ||
    lower.includes("fetch failed") ||
    lower.includes("network error")
  ) {
    return "Bağlantı geçici olarak kesildi (mobil ağ geçişi veya ekran kilidi). İnternet bağlantın aktifse Tekrar Dene butonuna dokunabilirsin.";
  }
  if (lower.includes("aborted") || lower.includes("aborterror")) {
    return "İstek yarıda kesildi (ekran kapandı veya bağlantı koptu). Tekrar Dene ile yanıtı tamamlayabilirsin.";
  }
  return raw;
}

/**
 * Slims historical base64 file parts on older turns (>2 file messages back) so
 * mobile 4G/5G requests don't re-upload megabytes of images on every follow-up turn.
 */
function slimOutgoingChatBody(init?: RequestInit): RequestInit | undefined {
  if (!init || typeof init.body !== "string") return init;
  try {
    const parsed = JSON.parse(init.body) as {
      messages?: Array<{
        id?: string;
        role?: string;
        parts?: Array<Record<string, unknown>>;
      }>;
    };
    if (!Array.isArray(parsed.messages) || parsed.messages.length <= 2) {
      return init;
    }

    // Keep full binary data URLs on the newest 2 messages that contain files
    const fileMsgIndices: number[] = [];
    parsed.messages.forEach((m, idx) => {
      if (
        Array.isArray(m.parts) &&
        m.parts.some(
          (p) =>
            p.type === "file" &&
            typeof p.url === "string" &&
            p.url.startsWith("data:")
        )
      ) {
        fileMsgIndices.push(idx);
      }
    });

    if (fileMsgIndices.length <= 2) return init;
    const keepSet = new Set(fileMsgIndices.slice(-2));

    const slimMessages = parsed.messages.map((m, idx) => {
      if (keepSet.has(idx) || !Array.isArray(m.parts)) return m;
      const nextParts = m.parts.map((p) => {
        if (
          p.type === "file" &&
          typeof p.url === "string" &&
          p.url.startsWith("data:") &&
          p.url.length > 4096
        ) {
          const fname =
            typeof p.filename === "string" ? p.filename : "ekli-dosya";
          return {
            type: "text",
            text: `[Önceki ekli dosya: ${fname}]`,
          };
        }
        return p;
      });
      return { ...m, parts: nextParts };
    });

    return {
      ...init,
      body: JSON.stringify({ ...parsed, messages: slimMessages }),
    };
  } catch {
    return init;
  }
}

const resilientChatFetch: typeof fetch = async (input, init) => {
  const preparedInit = slimOutgoingChatBody(init);
  const delays = [650, 1400];
  let lastErr: unknown = null;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const res = await fetch(input, preparedInit);
      if (
        (res.status === 502 || res.status === 503 || res.status === 504) &&
        attempt < delays.length &&
        !preparedInit?.signal?.aborted
      ) {
        await res.body?.cancel().catch(() => null);
        await new Promise((r) => setTimeout(r, delays[attempt]));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (preparedInit?.signal?.aborted || attempt >= delays.length) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }

  throw lastErr ?? new Error("Sunucuya bağlanılamadı.");
};

function syncCloudMessageBackup(
  convId: string,
  role: "user" | "assistant",
  content: string,
  modelId: string,
  useKeepalive = false
): void {
  const trimmed = content.trim();
  if (!convId || !trimmed) return;
  const payload = JSON.stringify({ role, content: trimmed, modelId });
  // Browser keepalive body cap is 64 KB; fall back to standard fetch for huge replies
  const canKeepalive = useKeepalive && payload.length < 56_000;
  void fetch(`/api/conversations/${convId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    keepalive: canKeepalive,
  }).catch(() => null);
}

function toSummary(conv: ConversationWithMessages): ConversationSummary {
  return {
    id: conv.id,
    title: conv.title,
    modelId: conv.modelId,
    systemPrompt: conv.systemPrompt,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  };
}

function storedToUIMessages(stored: StoredMessage[]): UIMessage[] {
  return stored.map((m) => {
    const parts: UIMessage["parts"] = [];
    if (Array.isArray(m.attachments)) {
      for (const att of m.attachments) {
        parts.push({
          type: "file",
          filename: att.filename,
          mediaType: att.mediaType,
          url: att.url ?? "",
        });
      }
    }
    if (m.content) {
      parts.push({ type: "text", text: m.content });
    }
    return {
      id: m.id,
      role: m.role,
      parts,
    };
  });
}

function uiToStoredMessages(
  uiMessages: UIMessage[],
  modelMap: Record<string, string>,
  fallbackModelId: string
): StoredMessage[] {
  const now = new Date().toISOString();
  return uiMessages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => {
      const content = m.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("");
      const attachments: StoredAttachment[] = m.parts
        .filter((p): p is FileUIPart => p.type === "file")
        .map((p) => ({
          filename: p.filename ?? "ekli-dosya",
          mediaType: p.mediaType,
          url:
            p.mediaType.startsWith("image/") &&
            p.url &&
            p.url.length <= MAX_PERSISTED_DATA_URL_CHARS
              ? p.url
              : undefined,
        }));
      return {
        id: m.id,
        role: m.role,
        content,
        modelId: modelMap[m.id] ?? fallbackModelId,
        attachments: attachments.length > 0 ? attachments : undefined,
        createdAt: now,
      };
    })
    .filter(
      (m) =>
        m.content.trim().length > 0 || (m.attachments && m.attachments.length > 0)
    );
}

interface VektorWorkspaceProps {
  initialUser: UserProfile | null;
}

export function VektorWorkspace({ initialUser }: VektorWorkspaceProps) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(initialUser);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [showSchemaNotice, setShowSchemaNotice] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [systemPromptOpen, setSystemPromptOpen] = useState(false);
  const [promptLibraryOpen, setPromptLibraryOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [localStore, setLocalStore] = useState<ConversationWithMessages[]>([]);
  const [customPrompts, setCustomPrompts] = useState<PromptTemplate[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [selectedModelId, setSelectedModelId] =
    useState<string>(DEFAULT_MODEL_ID);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [webSearchMode, setWebSearchMode] = useState<WebSearchMode>("auto");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [messageModels, setMessageModels] = useState<Record<string, string>>(
    {}
  );
  const [chatQuota, setChatQuota] = useState<{
    remaining: number;
    limit: number;
    unlimited?: boolean;
  } | null>(null);
  const [customError, setCustomError] = useState<string | null>(null);

  // Refs to prevent stale closures inside useChat onFinish
  const activeConversationIdRef = useRef<string | null>(activeConversationId);
  const selectedModelIdRef = useRef<string>(selectedModelId);
  const systemPromptRef = useRef<string>(systemPrompt);
  const webSearchModeRef = useRef<WebSearchMode>(webSearchMode);
  const cloudSyncedRef = useRef<boolean>(cloudSynced);
  const messageModelsRef = useRef<Record<string, string>>(messageModels);
  const localStoreRef = useRef<ConversationWithMessages[]>(localStore);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);
  useEffect(() => {
    selectedModelIdRef.current = selectedModelId;
  }, [selectedModelId]);
  useEffect(() => {
    systemPromptRef.current = systemPrompt;
  }, [systemPrompt]);
  useEffect(() => {
    webSearchModeRef.current = webSearchMode;
  }, [webSearchMode]);
  useEffect(() => {
    cloudSyncedRef.current = cloudSynced;
  }, [cloudSynced]);
  useEffect(() => {
    messageModelsRef.current = messageModels;
  }, [messageModels]);
  useEffect(() => {
    localStoreRef.current = localStore;
  }, [localStore]);

  const allPrompts = useMemo(
    () => [...customPrompts, ...BUILTIN_PROMPTS],
    [customPrompts]
  );

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  const refreshQuota = useCallback(async () => {
    try {
      const res = await fetch("/api/quota", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        unlimited?: boolean;
        chat?: { remaining: number; limit: number };
      };
      if (data.chat) {
        setChatQuota({
          remaining: data.chat.remaining,
          limit: data.chat.limit,
          unlimited: Boolean(data.unlimited),
        });
      }
    } catch {
      // Ignore quota polling failure
    }
  }, []);

  // Load user custom prompts & live Upstash quota once on client mount
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setCustomPrompts(loadCustomPrompts());
      void refreshQuota();
    });
    return () => {
      active = false;
    };
  }, [refreshQuota]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        fetch: resilientChatFetch,
      }),
    []
  );

  const persistLocalConversation = useCallback(
    (
      convId: string,
      updatedMessages: UIMessage[],
      modelMap: Record<string, string>,
      titleHint?: string
    ) => {
      const now = new Date().toISOString();
      const storedMessages = uiToStoredMessages(
        updatedMessages,
        modelMap,
        selectedModelIdRef.current
      );
      const firstUserMsg = storedMessages.find((m) => m.role === "user");
      const fallbackText =
        firstUserMsg?.content ||
        firstUserMsg?.attachments?.[0]?.filename ||
        "Yeni Sohbet";
      const derivedTitle = titleHint ?? deriveConversationTitle(fallbackText);

      const currentList = localStoreRef.current;
      const existing = currentList.find((c) => c.id === convId);
      const nextConv: ConversationWithMessages = {
        id: convId,
        title: existing?.title || derivedTitle,
        modelId: selectedModelIdRef.current,
        systemPrompt: systemPromptRef.current,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        messages: storedMessages,
      };

      const nextStore = [
        nextConv,
        ...currentList.filter((c) => c.id !== convId),
      ];
      localStoreRef.current = nextStore;
      setLocalStore(nextStore);
      saveLocalConversations(nextStore);
      setConversations(nextStore.map(toSummary));
    },
    []
  );

  const {
    messages,
    setMessages,
    sendMessage,
    regenerate,
    stop,
    status,
    error,
    clearError,
  } = useChat({
    transport,
    onFinish: ({ message, messages: allMessages, isError }) => {
      const usedModelId = selectedModelIdRef.current;
      const nextModelMap = {
        ...messageModelsRef.current,
        [message.id]: usedModelId,
      };
      setMessageModels(nextModelMap);
      messageModelsRef.current = nextModelMap;
      void refreshQuota();

      const convId = activeConversationIdRef.current;
      if (!convId) return;

      const storedAll = uiToStoredMessages(allMessages, nextModelMap, usedModelId);

      if (!cloudSyncedRef.current) {
        if (storedAll.length > 0) {
          persistLocalConversation(convId, allMessages, nextModelMap);
        }
      } else {
        if (storedAll.length > 0) {
          saveCloudShadowMessages(convId, storedAll);
          const lastStored = storedAll[storedAll.length - 1];
          if (lastStored?.role === "assistant" && lastStored.content.trim()) {
            syncCloudMessageBackup(
              convId,
              "assistant",
              lastStored.content,
              usedModelId,
              true
            );
          }
        }
        if (!isError) {
          const now = new Date().toISOString();
          setConversations((prev) => {
            const target = prev.find((c) => c.id === convId);
            if (!target) return prev;
            return [
              { ...target, updatedAt: now, modelId: usedModelId },
              ...prev.filter((c) => c.id !== convId),
            ];
          });
        }
      }
    },
    onError: (err) => {
      setCustomError(
        normalizeClientErrorTR(err.message) ||
          "Yanıt alınırken beklenmeyen bir hata oluştu."
      );
    },
  });

  const messagesRef = useRef<UIMessage[]>(messages);
  const statusRef = useRef(status);
  const wasStreamingOnHideRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const flushActiveSnapshot = useCallback(
    (useKeepalive = false) => {
      const convId = activeConversationIdRef.current;
      const currentMsgs = messagesRef.current;
      if (!convId || currentMsgs.length === 0) return;

      const usedModel = selectedModelIdRef.current;
      const stored = uiToStoredMessages(
        currentMsgs,
        messageModelsRef.current,
        usedModel
      );
      if (stored.length === 0) return;

      if (!cloudSyncedRef.current) {
        persistLocalConversation(
          convId,
          currentMsgs,
          messageModelsRef.current
        );
      } else {
        saveCloudShadowMessages(convId, stored);
        if (useKeepalive) {
          const last = stored[stored.length - 1];
          if (last?.role === "assistant" && last.content.trim()) {
            syncCloudMessageBackup(
              convId,
              "assistant",
              last.content,
              last.modelId ?? usedModel,
              true
            );
          }
        }
      }
    },
    [persistLocalConversation]
  );

  // Continuous incremental auto-save so user & assistant messages survive mid-stream reloads
  useEffect(() => {
    if (!activeConversationId || messages.length === 0) return;
    const delayMs =
      status === "streaming" || status === "submitted" ? 600 : 80;
    const timer = window.setTimeout(() => {
      flushActiveSnapshot(false);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [activeConversationId, messages, status, flushActiveSnapshot]);

  // Mobile screen lock / tab background flush + screen-unlock cloud recovery
  useEffect(() => {
    function handlePageHide() {
      if (
        statusRef.current === "streaming" ||
        statusRef.current === "submitted"
      ) {
        wasStreamingOnHideRef.current = true;
      }
      flushActiveSnapshot(true);
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        handlePageHide();
        return;
      }

      // Screen turned back ON: if a cloud stream was active when locked, pull server-completed reply
      if (
        document.visibilityState === "visible" &&
        wasStreamingOnHideRef.current
      ) {
        wasStreamingOnHideRef.current = false;
        const convId = activeConversationIdRef.current;
        if (cloudSyncedRef.current && convId) {
          window.setTimeout(async () => {
            if (
              statusRef.current === "streaming" ||
              statusRef.current === "submitted" ||
              activeConversationIdRef.current !== convId
            ) {
              return;
            }
            try {
              const res = await fetch(`/api/conversations/${convId}`, {
                cache: "no-store",
              });
              if (!res.ok) return;
              const data = (await res.json()) as {
                conversation: ConversationWithMessages;
              };
              const { messages: mergedMsgs, unsyncedAssistant } =
                reconcileCloudWithShadow(convId, data.conversation.messages);
              if (unsyncedAssistant) {
                syncCloudMessageBackup(
                  convId,
                  "assistant",
                  unsyncedAssistant.content,
                  unsyncedAssistant.modelId ?? selectedModelIdRef.current,
                  false
                );
              }
              const modelMap: Record<string, string> = {};
              for (const m of mergedMsgs) {
                if (m.modelId) modelMap[m.id] = m.modelId;
              }
              setMessageModels(modelMap);
              messageModelsRef.current = modelMap;
              setMessages(storedToUIMessages(mergedMsgs));
            } catch {
              // Keep existing local messages intact on offline wake
            }
          }, 700);
        }
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [flushActiveSnapshot, setMessages]);

  // Load initial conversations & automatically restore last active conversation across mobile reloads
  useEffect(() => {
    let cancelled = false;

    async function bootstrapConversations() {
      const rememberedId = loadActiveConversationId();

      if (user) {
        try {
          const res = await fetch("/api/conversations", { cache: "no-store" });
          if (res.ok) {
            const data = (await res.json()) as {
              schemaReady?: boolean;
              conversations?: ConversationSummary[];
            };
            if (cancelled) return;
            if (data.schemaReady) {
              const list = data.conversations ?? [];
              setCloudSynced(true);
              cloudSyncedRef.current = true;
              setShowSchemaNotice(false);
              setConversations(list);

              if (
                rememberedId &&
                !activeConversationIdRef.current &&
                list.some((c) => c.id === rememberedId)
              ) {
                try {
                  const detailRes = await fetch(
                    `/api/conversations/${rememberedId}`,
                    { cache: "no-store" }
                  );
                  if (detailRes.ok && !cancelled) {
                    const detailData = (await detailRes.json()) as {
                      conversation: ConversationWithMessages;
                    };
                    const conv = detailData.conversation;
                    const { messages: mergedMsgs, unsyncedAssistant } =
                      reconcileCloudWithShadow(conv.id, conv.messages);
                    if (unsyncedAssistant) {
                      syncCloudMessageBackup(
                        conv.id,
                        "assistant",
                        unsyncedAssistant.content,
                        unsyncedAssistant.modelId ??
                          (conv.modelId || DEFAULT_MODEL_ID),
                        false
                      );
                    }
                    setActiveConversationId(conv.id);
                    activeConversationIdRef.current = conv.id;
                    setSelectedModelId(conv.modelId || DEFAULT_MODEL_ID);
                    selectedModelIdRef.current =
                      conv.modelId || DEFAULT_MODEL_ID;
                    setSystemPrompt(conv.systemPrompt ?? "");
                    systemPromptRef.current = conv.systemPrompt ?? "";

                    const modelMap: Record<string, string> = {};
                    for (const msg of mergedMsgs) {
                      if (msg.modelId) modelMap[msg.id] = msg.modelId;
                    }
                    setMessageModels(modelMap);
                    messageModelsRef.current = modelMap;
                    setMessages(storedToUIMessages(mergedMsgs));
                  }
                } catch {
                  // Ignore single conversation auto-restore error
                }
              }
              return;
            }
            setCloudSynced(false);
            cloudSyncedRef.current = false;
            setShowSchemaNotice(true);
          }
        } catch {
          if (!cancelled) {
            setCloudSynced(false);
            cloudSyncedRef.current = false;
          }
        }
      }

      if (cancelled) return;
      const local = await loadLocalConversationsAsync();
      if (cancelled) return;
      localStoreRef.current = local;
      setLocalStore(local);
      setConversations(local.map(toSummary));

      if (rememberedId && !activeConversationIdRef.current) {
        const target = local.find((c) => c.id === rememberedId);
        if (target) {
          setActiveConversationId(target.id);
          activeConversationIdRef.current = target.id;
          setSelectedModelId(target.modelId || DEFAULT_MODEL_ID);
          selectedModelIdRef.current = target.modelId || DEFAULT_MODEL_ID;
          setSystemPrompt(target.systemPrompt ?? "");
          systemPromptRef.current = target.systemPrompt ?? "";

          const modelMap: Record<string, string> = {};
          for (const msg of target.messages) {
            if (msg.modelId) modelMap[msg.id] = msg.modelId;
          }
          setMessageModels(modelMap);
          messageModelsRef.current = modelMap;
          setMessages(storedToUIMessages(target.messages));
        }
      }
    }

    void bootstrapConversations();
    return () => {
      cancelled = true;
    };
  }, [user, setMessages]);

  const isBusy = status === "submitted" || status === "streaming";
  const activeModel = getModelConfig(selectedModelId);

  const activeConversationTitle = useMemo(() => {
    if (!activeConversationId) return "Vektor AI Sohbeti";
    return (
      conversations.find((c) => c.id === activeConversationId)?.title ??
      "Vektor AI Sohbeti"
    );
  }, [activeConversationId, conversations]);

  const handleAddFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setCustomError(null);
      const { accepted, errors } = await processFilesToAttachments(
        files,
        attachments.length
      );
      if (accepted.length > 0) {
        setAttachments((prev) => [...prev, ...accepted]);
      }
      if (errors.length > 0) {
        setCustomError(errors[0]);
      }
    },
    [attachments.length]
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleAddCustomPrompt = useCallback((template: PromptTemplate) => {
    setCustomPrompts((prev) => {
      const next = [template, ...prev];
      saveCustomPrompts(next);
      return next;
    });
  }, []);

  const handleDeleteCustomPrompt = useCallback((id: string) => {
    setCustomPrompts((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCustomPrompts(next);
      return next;
    });
  }, []);

  const handleUsePromptTemplate = useCallback((template: PromptTemplate) => {
    setInput(template.content);
  }, []);

  const handleNewChat = useCallback(() => {
    if (isBusy) stop();
    flushActiveSnapshot(false);
    setActiveConversationId(null);
    activeConversationIdRef.current = null;
    saveActiveConversationId(null);
    setMessages([]);
    setMessageModels({});
    messageModelsRef.current = {};
    setAttachments([]);
    setSystemPrompt("");
    setCustomError(null);
    clearError();
  }, [isBusy, stop, flushActiveSnapshot, setMessages, clearError]);

  const handleSelectChat = useCallback(
    async (id: string) => {
      if (id === activeConversationIdRef.current) return;
      if (isBusy) stop();
      flushActiveSnapshot(false);
      setCustomError(null);
      setAttachments([]);
      clearError();

      if (cloudSyncedRef.current) {
        try {
          const res = await fetch(`/api/conversations/${id}`, {
            cache: "no-store",
          });
          if (!res.ok) {
            setCustomError("Seçilen sohbet yüklenemedi.");
            return;
          }
          const data = (await res.json()) as {
            conversation: ConversationWithMessages;
          };
          const conv = data.conversation;
          const { messages: mergedMsgs, unsyncedAssistant } =
            reconcileCloudWithShadow(conv.id, conv.messages);
          if (unsyncedAssistant) {
            syncCloudMessageBackup(
              conv.id,
              "assistant",
              unsyncedAssistant.content,
              unsyncedAssistant.modelId ?? (conv.modelId || DEFAULT_MODEL_ID),
              false
            );
          }

          setActiveConversationId(conv.id);
          activeConversationIdRef.current = conv.id;
          saveActiveConversationId(conv.id);
          setSelectedModelId(conv.modelId || DEFAULT_MODEL_ID);
          selectedModelIdRef.current = conv.modelId || DEFAULT_MODEL_ID;
          setSystemPrompt(conv.systemPrompt ?? "");
          systemPromptRef.current = conv.systemPrompt ?? "";

          const modelMap: Record<string, string> = {};
          for (const msg of mergedMsgs) {
            if (msg.modelId) modelMap[msg.id] = msg.modelId;
          }
          setMessageModels(modelMap);
          messageModelsRef.current = modelMap;
          setMessages(storedToUIMessages(mergedMsgs));
          return;
        } catch {
          setCustomError("Sohbet geçmişi alınırken bağlantı hatası oluştu.");
          return;
        }
      }

      const localConv = localStoreRef.current.find((c) => c.id === id);
      if (!localConv) return;
      setActiveConversationId(localConv.id);
      activeConversationIdRef.current = localConv.id;
      saveActiveConversationId(localConv.id);
      setSelectedModelId(localConv.modelId || DEFAULT_MODEL_ID);
      selectedModelIdRef.current = localConv.modelId || DEFAULT_MODEL_ID;
      setSystemPrompt(localConv.systemPrompt ?? "");
      systemPromptRef.current = localConv.systemPrompt ?? "";

      const modelMap: Record<string, string> = {};
      for (const msg of localConv.messages) {
        if (msg.modelId) modelMap[msg.id] = msg.modelId;
      }
      setMessageModels(modelMap);
      messageModelsRef.current = modelMap;
      setMessages(storedToUIMessages(localConv.messages));
    },
    [isBusy, stop, flushActiveSnapshot, setMessages, clearError]
  );

  const handleDeleteChat = useCallback(
    async (id: string) => {
      removeCloudShadowMessages(id);
      if (cloudSyncedRef.current) {
        await fetch(`/api/conversations/${id}`, { method: "DELETE" }).catch(
          () => null
        );
        setConversations((prev) => prev.filter((c) => c.id !== id));
      } else {
        const nextStore = localStoreRef.current.filter((c) => c.id !== id);
        localStoreRef.current = nextStore;
        setLocalStore(nextStore);
        saveLocalConversations(nextStore);
        setConversations(nextStore.map(toSummary));
      }

      if (activeConversationIdRef.current === id) {
        handleNewChat();
      }
    },
    [handleNewChat]
  );

  const handleRenameChat = useCallback(async (id: string, title: string) => {
    if (cloudSyncedRef.current) {
      await fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      }).catch(() => null);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title } : c))
      );
    } else {
      const nextStore = localStoreRef.current.map((c) =>
        c.id === id ? { ...c, title } : c
      );
      setLocalStore(nextStore);
      saveLocalConversations(nextStore);
      setConversations(nextStore.map(toSummary));
    }
  }, []);

  const handleSelectModel = useCallback((modelId: string) => {
    const resolvedCfg = getModelConfig(modelId);
    if (resolvedCfg.comingSoon) return;
    const safeId = resolvedCfg.id;
    setSelectedModelId(safeId);
    selectedModelIdRef.current = safeId;

    const convId = activeConversationIdRef.current;
    if (!convId) return;

    if (cloudSyncedRef.current) {
      fetch(`/api/conversations/${convId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId: safeId }),
      }).catch(() => null);
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, modelId: safeId } : c))
      );
    } else {
      const nextStore = localStoreRef.current.map((c) =>
        c.id === convId ? { ...c, modelId: safeId } : c
      );
      setLocalStore(nextStore);
      saveLocalConversations(nextStore);
      setConversations(nextStore.map(toSummary));
    }
  }, []);

  const handleSaveSystemPrompt = useCallback((nextPrompt: string) => {
    setSystemPrompt(nextPrompt);
    systemPromptRef.current = nextPrompt;

    const convId = activeConversationIdRef.current;
    if (!convId) return;

    if (cloudSyncedRef.current) {
      fetch(`/api/conversations/${convId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemPrompt: nextPrompt }),
      }).catch(() => null);
    } else {
      const nextStore = localStoreRef.current.map((c) =>
        c.id === convId ? { ...c, systemPrompt: nextPrompt } : c
      );
      setLocalStore(nextStore);
      saveLocalConversations(nextStore);
      setConversations(nextStore.map(toSummary));
    }
  }, []);

  const submitPrompt = useCallback(
    async (
      text: string,
      overrideModelId?: string,
      pendingFiles: PendingAttachment[] = []
    ) => {
      const trimmed = text.trim();
      if ((!trimmed && pendingFiles.length === 0) || isBusy) return;

      setCustomError(null);
      clearError();

      const hasBinaryMedia = pendingFiles.some(
        (f) => f.kind === "image" || f.kind === "pdf"
      );

      let targetModelId = overrideModelId ?? selectedModelIdRef.current;
      const targetConfig = getModelConfig(targetModelId);
      if (hasBinaryMedia && !targetConfig.supportsVision) {
        targetModelId = VISION_FALLBACK_MODEL_ID;
      }

      if (targetModelId !== selectedModelIdRef.current) {
        setSelectedModelId(targetModelId);
        selectedModelIdRef.current = targetModelId;
      }

      let convId = activeConversationIdRef.current;

      if (!convId) {
        const titleSource =
          trimmed ||
          pendingFiles[0]?.filename ||
          "Yeni Sohbet";
        const title = deriveConversationTitle(titleSource);

        if (cloudSyncedRef.current) {
          try {
            const res = await fetch("/api/conversations", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                title,
                modelId: targetModelId,
                systemPrompt: systemPromptRef.current,
              }),
            });
            if (res.ok) {
              const data = (await res.json()) as {
                conversation: ConversationSummary;
              };
              convId = data.conversation.id;
              setActiveConversationId(convId);
              activeConversationIdRef.current = convId;
              saveActiveConversationId(convId);
              setConversations((prev) => [data.conversation, ...prev]);
            }
          } catch {
            // Fall through to local id if cloud creation fails
          }
        }

        if (!convId) {
          convId = createClientId();
          const now = new Date().toISOString();
          const newLocalConv: ConversationWithMessages = {
            id: convId,
            title,
            modelId: targetModelId,
            systemPrompt: systemPromptRef.current,
            createdAt: now,
            updatedAt: now,
            messages: [],
          };
          const nextStore = [newLocalConv, ...localStoreRef.current];
          localStoreRef.current = nextStore;
          setLocalStore(nextStore);
          saveLocalConversations(nextStore);
          setConversations(nextStore.map(toSummary));
          setActiveConversationId(convId);
          activeConversationIdRef.current = convId;
          saveActiveConversationId(convId);
        }
      }

      const fileParts: FileUIPart[] = pendingFiles.map((f) => ({
        type: "file",
        filename: f.filename,
        mediaType: f.mediaType,
        url: f.dataUrl,
      }));

      setInput("");
      setAttachments([]);

      const bodyPayload = {
        modelId: targetModelId,
        systemPrompt: systemPromptRef.current,
        conversationId: cloudSyncedRef.current ? convId : null,
        webSearchMode: webSearchModeRef.current,
      };

      if (fileParts.length > 0) {
        await sendMessage(
          {
            text:
              trimmed ||
              "Eklediğim dosyayı inceleyip Türkçe olarak analiz eder misin?",
            files: fileParts,
          },
          { body: bodyPayload }
        );
      } else {
        await sendMessage({ text: trimmed }, { body: bodyPayload });
      }
    },
    [isBusy, clearError, sendMessage]
  );

  const handleEditMessage = useCallback(
    async (messageIndex: number, newText: string) => {
      if (isBusy) return;
      const targetMsg = messages[messageIndex];
      if (!targetMsg || targetMsg.role !== "user") return;

      setCustomError(null);
      clearError();

      const existingFiles = targetMsg.parts.filter(
        (p): p is FileUIPart => p.type === "file" && Boolean(p.url)
      );
      const prefix = messages.slice(0, messageIndex);
      setMessages(prefix);

      const bodyPayload = {
        modelId: selectedModelIdRef.current,
        systemPrompt: systemPromptRef.current,
        conversationId: cloudSyncedRef.current
          ? activeConversationIdRef.current
          : null,
        webSearchMode: webSearchModeRef.current,
      };

      if (existingFiles.length > 0) {
        await sendMessage(
          { text: newText, files: existingFiles },
          { body: bodyPayload }
        );
      } else {
        await sendMessage({ text: newText }, { body: bodyPayload });
      }
    },
    [isBusy, messages, clearError, setMessages, sendMessage]
  );

  const handleRegenerate = useCallback(() => {
    if (isBusy) return;
    setCustomError(null);
    clearError();
    regenerate({
      body: {
        modelId: selectedModelIdRef.current,
        systemPrompt: systemPromptRef.current,
        conversationId: cloudSyncedRef.current
          ? activeConversationIdRef.current
          : null,
        isRegenerate: true,
        webSearchMode: webSearchModeRef.current,
      },
    });
  }, [isBusy, clearError, regenerate]);

  const handleExportMarkdown = useCallback(() => {
    const md = buildMarkdownExport({
      title: activeConversationTitle,
      messages,
      messageModels,
      activeModelId: selectedModelId,
      systemPrompt,
    });
    triggerFileDownload(md, activeConversationTitle, "md", "text/markdown");
  }, [
    activeConversationTitle,
    messages,
    messageModels,
    selectedModelId,
    systemPrompt,
  ]);

  const handleExportJson = useCallback(() => {
    const json = buildJsonExport({
      id: activeConversationId,
      title: activeConversationTitle,
      messages,
      messageModels,
      activeModelId: selectedModelId,
      systemPrompt,
    });
    triggerFileDownload(
      json,
      activeConversationTitle,
      "json",
      "application/json"
    );
  }, [
    activeConversationId,
    activeConversationTitle,
    messages,
    messageModels,
    selectedModelId,
    systemPrompt,
  ]);

  const handleCopyMarkdown = useCallback(async () => {
    try {
      const md = buildMarkdownExport({
        title: activeConversationTitle,
        messages,
        messageModels,
        activeModelId: selectedModelId,
        systemPrompt,
      });
      await navigator.clipboard.writeText(md);
      return true;
    } catch {
      return false;
    }
  }, [
    activeConversationTitle,
    messages,
    messageModels,
    selectedModelId,
    systemPrompt,
  ]);

  const handleSignOut = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setCloudSynced(false);
    setShowSchemaNotice(false);
    handleNewChat();
    const local = loadLocalConversations();
    setLocalStore(local);
    setConversations(local.map(toSummary));
    router.refresh();
  }, [handleNewChat, router]);

  function handleDragEnter(e: DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);
    const droppedFiles = Array.from(e.dataTransfer.files ?? []);
    if (droppedFiles.length > 0) {
      handleAddFiles(droppedFiles);
    }
  }

  const displayedError = normalizeClientErrorTR(
    customError ?? error?.message ?? null
  );

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex h-dvh w-full overflow-hidden bg-[#090d16] text-slate-100"
    >
      {/* Drag & Drop File Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#090d16]/85 backdrop-blur-xs">
          <div className="flex flex-col items-center rounded-3xl border-2 border-dashed border-sky-400/80 bg-[#0f192e]/95 px-10 py-8 text-center shadow-2xl">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-300">
              <UploadSimple size={26} aria-hidden="true" />
            </div>
            <p className="text-base font-semibold text-slate-50">
              Dosyayı buraya bırak
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Görsel (PNG/JPG/WEBP), PDF veya kod/metin dosyası ekleyebilirsin
            </p>
          </div>
        </div>
      )}

      <Sidebar
        conversations={conversations}
        activeId={activeConversationId}
        user={user}
        cloudSynced={cloudSynced}
        mobileOpen={mobileSidebarOpen}
        promptCount={allPrompts.length}
        chatQuota={chatQuota}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
        onRenameChat={handleRenameChat}
        onOpenPromptLibrary={() => setPromptLibraryOpen(true)}
        onSignOut={handleSignOut}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#18233a] bg-[#0a0f1c]/90 px-3 backdrop-blur-md sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Sohbet menüsünü aç"
              className="cursor-pointer rounded-xl border border-[#1f2d4a] bg-[#11192b] p-2 text-slate-300 transition-colors hover:border-[#324873] hover:text-white lg:hidden"
            >
              <List size={18} aria-hidden="true" />
            </button>

            <ModelSelector
              selectedModelId={selectedModelId}
              onSelectModel={handleSelectModel}
              disabled={isBusy}
            />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              title="Komut Paleti (Ctrl+K)"
              aria-label="Komut paletini aç (Ctrl+K)"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
            >
              <Command size={14} className="text-sky-400" aria-hidden="true" />
              <span className="hidden md:inline">Ara</span>
              <kbd className="hidden rounded border border-[#2a3c61] bg-[#0b1222] px-1 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setSystemPromptOpen(true)}
              title="Sistem Komutu Ayarları"
              aria-label="Sistem komutu ayarlarını aç"
              className="hidden cursor-pointer items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-[#324873] hover:text-white lg:inline-flex"
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>{systemPrompt ? "Rol Aktif" : "Asistan Rolü"}</span>
            </button>

            {messages.length > 0 && (
              <>
                <ExportMenu
                  onExportMarkdown={handleExportMarkdown}
                  onExportJson={handleExportJson}
                  onCopyMarkdown={handleCopyMarkdown}
                />

                <button
                  type="button"
                  onClick={handleNewChat}
                  title="Yeni Sohbet"
                  aria-label="Yeni sohbet başlat"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-emerald-500/45 hover:text-emerald-300"
                >
                  <Plus size={15} weight="bold" aria-hidden="true" />
                  <span className="hidden sm:inline">Yeni</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Optional Supabase SQL Setup Hint */}
        {showSchemaNotice && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Database
                size={15}
                className="shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <span>
                Bulut sohbet kaydı şu an başlatılıyor. O zamana kadar sohbetlerin
                tarayıcıda yerel olarak saklanır.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowSchemaNotice(false)}
              aria-label="Uyarıyı kapat"
              className="shrink-0 cursor-pointer rounded p-1 text-amber-300 hover:bg-amber-500/20"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        <MessageList
          messages={messages}
          status={status}
          errorMessage={displayedError}
          activeModelId={selectedModelId}
          messageModels={messageModels}
          onSelectStarter={(prompt, recommendedModelId) => {
            submitPrompt(prompt, recommendedModelId);
          }}
          onRegenerate={handleRegenerate}
          onEditMessage={handleEditMessage}
          onClearError={() => {
            setCustomError(null);
            clearError();
          }}
        />

        <Composer
          value={input}
          onChange={setInput}
          onSubmit={() => submitPrompt(input, undefined, attachments)}
          onStop={stop}
          isStreaming={isBusy}
          hasSystemPrompt={Boolean(systemPrompt.trim())}
          onOpenSystemPrompt={() => setSystemPromptOpen(true)}
          onOpenPromptLibrary={() => setPromptLibraryOpen(true)}
          activeModelName={activeModel.name}
          activeModelSupportsVision={Boolean(activeModel.supportsVision)}
          attachments={attachments}
          onAddFiles={handleAddFiles}
          onRemoveAttachment={handleRemoveAttachment}
          prompts={allPrompts}
          onPickPrompt={handleUsePromptTemplate}
          webSearchMode={webSearchMode}
          onCycleWebSearchMode={() =>
            setWebSearchMode((prev) =>
              prev === "auto" ? "on" : prev === "on" ? "off" : "auto"
            )
          }
        />
      </div>

      <SystemPromptModal
        open={systemPromptOpen}
        value={systemPrompt}
        onSave={handleSaveSystemPrompt}
        onClose={() => setSystemPromptOpen(false)}
      />

      <PromptLibraryModal
        open={promptLibraryOpen}
        prompts={allPrompts}
        onUsePrompt={handleUsePromptTemplate}
        onAddCustomPrompt={handleAddCustomPrompt}
        onDeleteCustomPrompt={handleDeleteCustomPrompt}
        onClose={() => setPromptLibraryOpen(false)}
      />

      <CommandPalette
        open={commandPaletteOpen}
        conversations={conversations}
        prompts={allPrompts}
        hasMessages={messages.length > 0}
        onClose={() => setCommandPaletteOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onSelectModel={handleSelectModel}
        onUsePrompt={handleUsePromptTemplate}
        onOpenSystemPrompt={() => setSystemPromptOpen(true)}
        onOpenPromptLibrary={() => setPromptLibraryOpen(true)}
        onOpenImageStudio={() => router.push("/studio")}
        onOpenYouTubeStudio={() => router.push("/youtube")}
        onOpenCodex={() => router.push("/codex")}
        onOpenStatus={() => router.push("/status")}
        onExportMarkdown={handleExportMarkdown}
        onExportJson={handleExportJson}
      />
    </div>
  );
}
