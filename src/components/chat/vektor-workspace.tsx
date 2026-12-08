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
  loadLocalConversations,
  saveLocalConversations,
} from "@/lib/storage/local-chats";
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
    () => new DefaultChatTransport({ api: "/api/chat" }),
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
      if (isError) return;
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

      if (!cloudSyncedRef.current) {
        persistLocalConversation(convId, allMessages, nextModelMap);
      } else {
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
    },
    onError: (err) => {
      setCustomError(
        err.message || "Yanıt alınırken beklenmeyen bir hata oluştu."
      );
    },
  });

  // Load initial conversations (Supabase when signed in + schema ready, otherwise localStorage)
  useEffect(() => {
    let cancelled = false;

    async function bootstrapConversations() {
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
              setCloudSynced(true);
              setShowSchemaNotice(false);
              setConversations(data.conversations ?? []);
              return;
            }
            setCloudSynced(false);
            setShowSchemaNotice(true);
          }
        } catch {
          if (!cancelled) {
            setCloudSynced(false);
          }
        }
      }

      if (cancelled) return;
      const local = loadLocalConversations();
      setLocalStore(local);
      setConversations(local.map(toSummary));
    }

    bootstrapConversations();
    return () => {
      cancelled = true;
    };
  }, [user]);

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
    setActiveConversationId(null);
    activeConversationIdRef.current = null;
    setMessages([]);
    setMessageModels({});
    setAttachments([]);
    setSystemPrompt("");
    setCustomError(null);
    clearError();
  }, [isBusy, stop, setMessages, clearError]);

  const handleSelectChat = useCallback(
    async (id: string) => {
      if (id === activeConversationIdRef.current) return;
      if (isBusy) stop();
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
          setActiveConversationId(conv.id);
          activeConversationIdRef.current = conv.id;
          setSelectedModelId(conv.modelId || DEFAULT_MODEL_ID);
          setSystemPrompt(conv.systemPrompt ?? "");

          const modelMap: Record<string, string> = {};
          for (const msg of conv.messages) {
            if (msg.modelId) modelMap[msg.id] = msg.modelId;
          }
          setMessageModels(modelMap);
          setMessages(storedToUIMessages(conv.messages));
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
      setSelectedModelId(localConv.modelId || DEFAULT_MODEL_ID);
      setSystemPrompt(localConv.systemPrompt ?? "");

      const modelMap: Record<string, string> = {};
      for (const msg of localConv.messages) {
        if (msg.modelId) modelMap[msg.id] = msg.modelId;
      }
      setMessageModels(modelMap);
      setMessages(storedToUIMessages(localConv.messages));
    },
    [isBusy, stop, setMessages, clearError]
  );

  const handleDeleteChat = useCallback(
    async (id: string) => {
      if (cloudSyncedRef.current) {
        await fetch(`/api/conversations/${id}`, { method: "DELETE" }).catch(
          () => null
        );
        setConversations((prev) => prev.filter((c) => c.id !== id));
      } else {
        const nextStore = localStoreRef.current.filter((c) => c.id !== id);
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
    setSelectedModelId(modelId);
    selectedModelIdRef.current = modelId;

    const convId = activeConversationIdRef.current;
    if (!convId) return;

    if (cloudSyncedRef.current) {
      fetch(`/api/conversations/${convId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId }),
      }).catch(() => null);
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, modelId } : c))
      );
    } else {
      const nextStore = localStoreRef.current.map((c) =>
        c.id === convId ? { ...c, modelId } : c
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
          setLocalStore(nextStore);
          saveLocalConversations(nextStore);
          setConversations(nextStore.map(toSummary));
          setActiveConversationId(convId);
          activeConversationIdRef.current = convId;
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

  const displayedError = customError ?? error?.message ?? null;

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
                Bulut sohbet kaydı için proje içindeki{" "}
                <code className="rounded bg-amber-950/60 px-1.5 py-0.5 font-mono text-[11px] text-amber-100">
                  supabase/schema.sql
                </code>{" "}
                dosyasını Supabase SQL Editor&apos;de bir kez çalıştır. O zamana
                kadar sohbetlerin tarayıcıda yerel olarak saklanır.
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
        onOpenStatus={() => router.push("/status")}
        onExportMarkdown={handleExportMarkdown}
        onExportJson={handleExportJson}
      />
    </div>
  );
}
