export type AIProviderId = "google" | "groq" | "openrouter";

export interface AIModelConfig {
  id: string;
  name: string;
  provider: AIProviderId;
  providerLabel: string;
  modelId: string;
  bedrockModelId?: string;
  defaultMaxOutputTokens?: number;
  tagline: string;
  category: "Genel" | "Ultra Hızlı" | "Kodlama & Akıl Yürütme";
  badge: string;
  contextWindow: string;
  isDefault?: boolean;
  comingSoon?: boolean;
  supportsVision?: boolean;
  supportsPdf?: boolean;
}

export type AttachmentKind = "image" | "pdf" | "text";

export interface PendingAttachment {
  id: string;
  filename: string;
  mediaType: string;
  size: number;
  kind: AttachmentKind;
  dataUrl: string;
}

export interface StoredAttachment {
  filename: string;
  mediaType: string;
  url?: string;
}

export interface StoredMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  modelId?: string;
  attachments?: StoredAttachment[];
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  modelId: string;
  systemPrompt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationWithMessages extends ConversationSummary {
  messages: StoredMessage[];
}

export interface UserProfile {
  id: string;
  email: string;
  role?: "user" | "moderator" | "admin";
  plan?: "free" | "plus" | "team";
  planExpiresAt?: string | null;
  isAdmin?: boolean;
  adminPath?: string | null;
}

export type PromptCategory = "Kodlama" | "Analiz" | "Yazım" | "Sistem";

export interface PromptTemplate {
  id: string;
  command: string;
  title: string;
  description: string;
  category: PromptCategory;
  content: string;
  recommendedModelId?: string;
  isCustom?: boolean;
}
