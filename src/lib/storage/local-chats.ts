import type { ConversationWithMessages, StoredMessage } from "@/types/chat";

const STORAGE_KEY = "vektor_ai_local_conversations_v1";
const ACTIVE_CONV_KEY = "vektor_ai_active_conv_v1";
const CLOUD_SHADOW_KEY = "vektor_ai_cloud_shadow_v1";

const IDB_NAME = "vektor_ai_chats_db";
const IDB_VERSION = 1;
const IDB_STORE_CONVS = "conversations";
const MAX_STORED_CONVERSATIONS = 120;

function openChatsDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_CONVS)) {
          db.createObjectStore(IDB_STORE_CONVS, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function stripAttachmentsFromOlderChats(
  conversations: ConversationWithMessages[],
  keepFullCount: number
): ConversationWithMessages[] {
  return conversations.map((conv, idx) => {
    if (idx < keepFullCount) return conv;
    return {
      ...conv,
      messages: conv.messages.map((m) =>
        m.attachments
          ? {
              ...m,
              attachments: m.attachments.map((a) => ({
                filename: a.filename,
                mediaType: a.mediaType,
              })),
            }
          : m
      ),
    };
  });
}

export function loadLocalConversations(): ConversationWithMessages[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as ConversationWithMessages[];
  } catch {
    return [];
  }
}

export async function loadLocalConversationsAsync(): Promise<
  ConversationWithMessages[]
> {
  const syncList = loadLocalConversations();
  const db = await openChatsDb();
  if (!db) return syncList;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_CONVS, "readonly");
      const store = tx.objectStore(IDB_STORE_CONVS);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result)
          ? (req.result as ConversationWithMessages[])
          : [];
        db.close();
        if (rows.length === 0 && syncList.length > 0) {
          void persistToIndexedDb(syncList);
          resolve(syncList);
          return;
        }
        // Merge by id, preferring whichever entry has more messages / newer updatedAt
        const mergedMap = new Map<string, ConversationWithMessages>();
        for (const item of [...rows, ...syncList]) {
          if (!item?.id) continue;
          const prev = mergedMap.get(item.id);
          if (!prev) {
            mergedMap.set(item.id, item);
          } else {
            const itemMsgs = item.messages?.length ?? 0;
            const prevMsgs = prev.messages?.length ?? 0;
            if (
              itemMsgs > prevMsgs ||
              (itemMsgs === prevMsgs && item.updatedAt > prev.updatedAt)
            ) {
              mergedMap.set(item.id, item);
            }
          }
        }
        const merged = Array.from(mergedMap.values())
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, MAX_STORED_CONVERSATIONS);
        resolve(merged);
      };
      req.onerror = () => {
        db.close();
        resolve(syncList);
      };
    } catch {
      db.close();
      resolve(syncList);
    }
  });
}

async function persistToIndexedDb(
  conversations: ConversationWithMessages[]
): Promise<void> {
  const db = await openChatsDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_CONVS, "readwrite");
      const store = tx.objectStore(IDB_STORE_CONVS);
      store.clear();
      for (const conv of conversations.slice(0, MAX_STORED_CONVERSATIONS)) {
        store.put(conv);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Self-healing persistence:
 * 1. Writes full high-capacity history (up to 120 chats + images) to IndexedDB.
 * 2. Writes fast boot mirror to localStorage; if mobile 5MB QuotaExceededError hits,
 *    progressively strips older base64 blobs and trims oldest chats so the active
 *    conversation NEVER fails to save.
 */
export function saveLocalConversations(
  conversations: ConversationWithMessages[]
): void {
  if (typeof window === "undefined") return;
  const capped = conversations.slice(0, MAX_STORED_CONVERSATIONS);
  void persistToIndexedDb(capped);

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(capped));
    return;
  } catch {
    // Pass 1: Strip base64 attachments from older chats (keep newest 2)
  }

  try {
    const slim1 = stripAttachmentsFromOlderChats(capped.slice(0, 60), 2);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slim1));
    return;
  } catch {
    // Pass 2: Strip all base64 data URLs in localStorage mirror (IndexedDB still holds full data)
  }

  try {
    const slim2 = stripAttachmentsFromOlderChats(capped.slice(0, 30), 0);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slim2));
    return;
  } catch {
    // Pass 3: Emergency keep latest 8 conversations text-only
    try {
      const slim3 = stripAttachmentsFromOlderChats(capped.slice(0, 8), 0);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slim3));
    } catch {
      // Storage completely locked (e.g. strict private mode with 0 quota)
    }
  }
}

export function loadActiveConversationId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_CONV_KEY) || null;
  } catch {
    return null;
  }
}

export function saveActiveConversationId(id: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (id) {
      window.localStorage.setItem(ACTIVE_CONV_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_CONV_KEY);
    }
  } catch {
    // Ignore storage lock
  }
}

type ShadowMap = Record<
  string,
  { updatedAt: string; messages: StoredMessage[] }
>;

function readShadowMap(): ShadowMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CLOUD_SHADOW_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as ShadowMap) : {};
  } catch {
    return {};
  }
}

function writeShadowMap(map: ShadowMap): void {
  if (typeof window === "undefined") return;
  const entries = Object.entries(map)
    .sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt))
    .slice(0, 20);
  const compact: ShadowMap = Object.fromEntries(
    entries.map(([k, v]) => [
      k,
      {
        updatedAt: v.updatedAt,
        messages: v.messages.map((m) =>
          m.attachments
            ? {
                ...m,
                attachments: m.attachments.map((a) => ({
                  filename: a.filename,
                  mediaType: a.mediaType,
                })),
              }
            : m
        ),
      },
    ])
  );
  try {
    window.localStorage.setItem(CLOUD_SHADOW_KEY, JSON.stringify(compact));
  } catch {
    try {
      const tiny = Object.fromEntries(Object.entries(compact).slice(0, 5));
      window.localStorage.setItem(CLOUD_SHADOW_KEY, JSON.stringify(tiny));
    } catch {
      // Ignore quota error
    }
  }
}

export function saveCloudShadowMessages(
  conversationId: string,
  messages: StoredMessage[]
): void {
  if (!conversationId || messages.length === 0) return;
  const map = readShadowMap();
  map[conversationId] = {
    updatedAt: new Date().toISOString(),
    messages,
  };
  writeShadowMap(map);
}

export function removeCloudShadowMessages(conversationId: string): void {
  const map = readShadowMap();
  if (map[conversationId]) {
    delete map[conversationId];
    writeShadowMap(map);
  }
}

/**
 * Reconciles cloud messages loaded from Supabase with any local shadow snapshot
 * captured right before a mobile screen-off / tab reload.
 * If Supabase missed the trailing assistant response (or only has a shorter fragment),
 * merges it back and returns `unsyncedAssistant` so the client can sync it to the cloud.
 */
export function reconcileCloudWithShadow(
  conversationId: string,
  cloudMessages: StoredMessage[]
): {
  messages: StoredMessage[];
  unsyncedAssistant: StoredMessage | null;
} {
  const shadow = readShadowMap()[conversationId]?.messages;
  if (!shadow || shadow.length === 0) {
    return { messages: cloudMessages, unsyncedAssistant: null };
  }

  const lastShadow = shadow[shadow.length - 1];
  if (!lastShadow || lastShadow.role !== "assistant" || !lastShadow.content.trim()) {
    return { messages: cloudMessages, unsyncedAssistant: null };
  }

  const lastCloud = cloudMessages[cloudMessages.length - 1];

  // Case 1: Cloud has the user message at the tail, but is missing the assistant response!
  if (!lastCloud || lastCloud.role === "user") {
    const merged = [...cloudMessages, lastShadow];
    return { messages: merged, unsyncedAssistant: lastShadow };
  }

  // Case 2: Cloud has a truncated assistant response shorter than what the client already received
  if (
    lastCloud.role === "assistant" &&
    lastShadow.content.trim().length > lastCloud.content.trim().length &&
    lastShadow.content.trim().startsWith(lastCloud.content.trim().slice(0, 40))
  ) {
    const updatedAssistant: StoredMessage = {
      ...lastCloud,
      content: lastShadow.content,
    };
    const merged = [...cloudMessages.slice(0, -1), updatedAssistant];
    return { messages: merged, unsyncedAssistant: updatedAssistant };
  }

  return { messages: cloudMessages, unsyncedAssistant: null };
}
