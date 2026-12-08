import { createClientId } from "@/lib/utils";
import type { AttachmentKind, PendingAttachment } from "@/types/chat";

export const MAX_ATTACHMENTS_PER_MESSAGE = 4;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_PDF_BYTES = 6 * 1024 * 1024; // 6 MB
const MAX_TEXT_BYTES = 512 * 1024; // 512 KB

const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "json",
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "py",
  "sql",
  "css",
  "scss",
  "html",
  "htm",
  "xml",
  "csv",
  "yml",
  "yaml",
  "sh",
  "bash",
  "toml",
  "ini",
  "go",
  "rs",
  "java",
  "c",
  "h",
  "cpp",
  "cs",
  "php",
  "rb",
  "swift",
  "kt",
  "log",
  "example",
]);

export const ACCEPTED_FILE_INPUT =
  "image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.sql,.css,.html,.csv,.yml,.yaml,.xml,.sh,.go,.rs,.java,.cpp,.cs,.log";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

function classifyFile(file: File): { kind: AttachmentKind; mediaType: string } | null {
  const type = (file.type || "").toLowerCase();
  const ext = getExtension(file.name);

  if (IMAGE_TYPES.has(type) || ["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) {
    const normalized =
      type && IMAGE_TYPES.has(type)
        ? type === "image/jpg"
          ? "image/jpeg"
          : type
        : ext === "jpg" || ext === "jpeg"
          ? "image/jpeg"
          : `image/${ext}`;
    return { kind: "image", mediaType: normalized };
  }

  if (type === "application/pdf" || ext === "pdf") {
    return { kind: "pdf", mediaType: "application/pdf" };
  }

  if (
    type.startsWith("text/") ||
    type === "application/json" ||
    type === "application/javascript" ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return { kind: "text", mediaType: "text/plain" };
  }

  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Dosya okunamadı."));
      }
    };
    reader.onerror = () => reject(new Error("Dosya okunurken hata oluştu."));
    reader.readAsDataURL(file);
  });
}

function utf8ToBase64DataUrl(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:text/plain;base64,${btoa(binary)}`;
}

export async function processFilesToAttachments(
  files: File[],
  existingCount: number
): Promise<{ accepted: PendingAttachment[]; errors: string[] }> {
  const accepted: PendingAttachment[] = [];
  const errors: string[] = [];

  const remainingSlots = Math.max(0, MAX_ATTACHMENTS_PER_MESSAGE - existingCount);
  if (files.length > remainingSlots) {
    errors.push(
      `Bir mesaja en fazla ${MAX_ATTACHMENTS_PER_MESSAGE} dosya ekleyebilirsin.`
    );
  }

  const slice = files.slice(0, remainingSlots);

  for (const file of slice) {
    const classified = classifyFile(file);
    if (!classified) {
      errors.push(
        `"${file.name}" desteklenmiyor (Görsel, PDF veya kod/metin dosyası seçebilirsin).`
      );
      continue;
    }

    if (classified.kind === "image" && file.size > MAX_IMAGE_BYTES) {
      errors.push(`"${file.name}" 4 MB görsel sınırını aşıyor.`);
      continue;
    }

    if (classified.kind === "pdf" && file.size > MAX_PDF_BYTES) {
      errors.push(`"${file.name}" 6 MB PDF sınırını aşıyor.`);
      continue;
    }

    if (classified.kind === "text" && file.size > MAX_TEXT_BYTES) {
      errors.push(`"${file.name}" 512 KB metin/kod dosyası sınırını aşıyor.`);
      continue;
    }

    try {
      const dataUrl =
        classified.kind === "text"
          ? utf8ToBase64DataUrl(await file.text())
          : await readFileAsDataUrl(file);

      accepted.push({
        id: createClientId(),
        filename: file.name,
        mediaType: classified.mediaType,
        size: file.size,
        kind: classified.kind,
        dataUrl,
      });
    } catch {
      errors.push(`"${file.name}" okunamadı.`);
    }
  }

  return { accepted, errors };
}
