import type { ConversationWithMessages } from "@/types/chat";

const STORAGE_KEY = "vektor_ai_local_conversations_v1";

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

export function saveLocalConversations(
  conversations: ConversationWithMessages[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch {
    // Ignore quota exceeded errors gracefully
  }
}
