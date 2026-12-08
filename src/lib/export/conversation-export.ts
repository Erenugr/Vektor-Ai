import type { UIMessage } from "ai";
import { getModelConfig } from "@/lib/ai/models";

function extractParts(message: UIMessage): {
  text: string;
  reasoning: string;
  files: string[];
} {
  let text = "";
  let reasoning = "";
  const files: string[] = [];

  for (const part of message.parts) {
    if (part.type === "text") {
      text += part.text;
    } else if (part.type === "reasoning") {
      reasoning += part.text;
    } else if (part.type === "file") {
      files.push(part.filename || part.mediaType || "ekli-dosya");
    }
  }

  return { text: text.trim(), reasoning: reasoning.trim(), files };
}

export function buildMarkdownExport(params: {
  title: string;
  messages: UIMessage[];
  messageModels: Record<string, string>;
  activeModelId: string;
  systemPrompt?: string;
}): string {
  const { title, messages, messageModels, activeModelId, systemPrompt } =
    params;
  const exportedAt = new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date());

  const lines: string[] = [
    `# ${title || "Vektor AI Sohbeti"}`,
    "",
    `- **Dışa Aktarım Tarihi:** ${exportedAt}`,
    `- **Varsayılan Model:** ${getModelConfig(activeModelId).name}`,
  ];

  if (systemPrompt?.trim()) {
    lines.push(`- **Sistem Komutu:** ${systemPrompt.trim()}`);
  }

  lines.push("", "---", "");

  for (const msg of messages) {
    const { text, reasoning, files } = extractParts(msg);
    if (msg.role === "user") {
      lines.push("## Kullanıcı", "");
      if (files.length > 0) {
        lines.push(`> **Ekli Dosyalar:** ${files.join(", ")}`, "");
      }
      lines.push(text || "_(Yalnızca ekli dosya)_", "");
    } else if (msg.role === "assistant") {
      const model = getModelConfig(messageModels[msg.id] ?? activeModelId);
      lines.push(`## Vektor AI (${model.name})`, "");
      if (reasoning) {
        lines.push(
          "<details>",
          "<summary>Düşünme Süreci</summary>",
          "",
          reasoning,
          "",
          "</details>",
          ""
        );
      }
      lines.push(text, "");
    }
  }

  return lines.join("\n");
}

export function buildJsonExport(params: {
  id: string | null;
  title: string;
  messages: UIMessage[];
  messageModels: Record<string, string>;
  activeModelId: string;
  systemPrompt?: string;
}): string {
  const { id, title, messages, messageModels, activeModelId, systemPrompt } =
    params;

  const payload = {
    app: "Vektor AI",
    exportedAt: new Date().toISOString(),
    conversation: {
      id,
      title: title || "Vektor AI Sohbeti",
      activeModelId,
      systemPrompt: systemPrompt ?? "",
      messages: messages.map((msg) => {
        const { text, reasoning, files } = extractParts(msg);
        return {
          id: msg.id,
          role: msg.role,
          modelId:
            msg.role === "assistant"
              ? (messageModels[msg.id] ?? activeModelId)
              : undefined,
          attachments: files.length > 0 ? files : undefined,
          reasoning: reasoning || undefined,
          content: text,
        };
      }),
    },
  };

  return JSON.stringify(payload, null, 2);
}

function slugifyFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "vektor-ai-sohbet";
}

export function triggerFileDownload(
  content: string,
  title: string,
  extension: "md" | "json",
  mimeType: string
): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugifyFilename(title)}.${extension}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
