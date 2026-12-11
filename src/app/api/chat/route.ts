import {
  convertToModelMessages,
  streamText,
  type FileUIPart,
  type UIMessage,
} from "ai";
import { after } from "next/server";
import { z } from "zod";
import { VISION_FALLBACK_MODEL_ID } from "@/lib/ai/models";
import {
  formatProviderErrorTR,
  resolveLanguageModel,
} from "@/lib/ai/providers";
import {
  buildRateLimitHeaders,
  enforceRateLimit,
  isAuthRequired,
  recordUsageMetric,
} from "@/lib/rate-limit/upstash";
import {
  formatWebSearchSystemAddendum,
  getIstanbulDateTimeString,
  runLiveWebSearch,
} from "@/lib/search/web-search";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const MAX_REQUEST_BYTES = 10 * 1024 * 1024; // 10 MB safety ceiling
const MAX_MESSAGES_PER_REQUEST = 60;
const MAX_SINGLE_MESSAGE_CHARS = 24_000;
const MAX_FILES_PER_MESSAGE = 4;

function buildDefaultSystemPrompt(modelName: string): string {
  const nowTR = getIstanbulDateTimeString();
  return `Sen Vektor AI platformunun ${modelName} yapay zekâ modelisin.
- Güncel tarih ve saat (Türkiye): ${nowTR}.
- Kendini her zaman Vektor AI / ${modelName} olarak tanıt; arka plandaki üçüncü parti altyapı veya harici model adlarından bahsetme.
- Kullanıcı aksini istemedikçe açık, akıcı ve doğal Türkçe yanıt ver.
- Kod yazarken temiz, modern ve üretim kalitesinde örnekler sun; kod bloklarında mutlaka programlama dilini belirt.
- Kullanıcı görsel, PDF veya kod dosyası eklediğinde içeriği dikkatle inceleyip doğrudan somut analiz yap.
- Canlı internet araştırması sonuçları sağlandığında bunları birincil kaynak olarak kullan ve kaynakları Markdown bağlantısı olarak paylaş.
- Gereksiz dolgu cümlelerinden kaçın; net, yapılandırılmış ve doğrudan faydalı cevaplar üret.`;
}

const chatRequestSchema = z.object({
  messages: z
    .array(z.any())
    .min(1, "En az bir mesaj gerekli.")
    .max(
      MAX_MESSAGES_PER_REQUEST,
      `Tek istekte en fazla ${MAX_MESSAGES_PER_REQUEST} mesaj gönderilebilir.`
    ),
  modelId: z.string().max(120).optional(),
  systemPrompt: z.string().max(4000).optional(),
  conversationId: z.string().uuid().optional().nullable(),
  isRegenerate: z.boolean().optional(),
  webSearchMode: z.enum(["auto", "on", "off"]).optional().default("auto"),
});

const MAX_DECODED_TEXT_CHARS = 80_000;

function extractTextFromUIMessage(msg: UIMessage): string {
  if (!Array.isArray(msg.parts)) return "";
  return msg.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("")
    .trim();
}

function extractAttachmentMetadata(msg: UIMessage) {
  if (!Array.isArray(msg.parts)) return [];
  return msg.parts
    .filter((p): p is FileUIPart => p.type === "file")
    .map((p) => ({
      filename: p.filename ?? "ekli-dosya",
      mediaType: p.mediaType,
    }));
}

function isTextFilePart(part: FileUIPart): boolean {
  const mt = (part.mediaType || "").toLowerCase();
  return (
    mt.startsWith("text/") ||
    mt === "application/json" ||
    mt === "application/javascript"
  );
}

function isBinaryMultimodalPart(part: FileUIPart): boolean {
  const mt = (part.mediaType || "").toLowerCase();
  return mt.startsWith("image/") || mt === "application/pdf";
}

function decodeDataUrlToUtf8(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(",");
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const payload = dataUrl.slice(commaIdx + 1);
    const raw = header.includes(";base64")
      ? Buffer.from(payload, "base64").toString("utf8")
      : decodeURIComponent(payload);
    return raw.length > MAX_DECODED_TEXT_CHARS
      ? `${raw.slice(0, MAX_DECODED_TEXT_CHARS)}\n\n[... dosya uzunluğu nedeniyle kırpıldı ...]`
      : raw;
  } catch {
    return null;
  }
}

function detectCodeFenceLang(filename?: string): string {
  if (!filename) return "text";
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "jsx",
    py: "python",
    sql: "sql",
    json: "json",
    md: "markdown",
    css: "css",
    html: "html",
    yml: "yaml",
    yaml: "yaml",
    sh: "bash",
    go: "go",
    rs: "rust",
    java: "java",
    cpp: "cpp",
    cs: "csharp",
  };
  return map[ext] ?? "text";
}

function normalizeMessagesForProvider(
  uiMessages: UIMessage[],
  allowBinaryMultimodal: boolean
): Array<Omit<UIMessage, "id">> {
  return uiMessages.map((msg) => {
    const parts: UIMessage["parts"] = [];

    for (const part of msg.parts ?? []) {
      if (part.type === "file") {
        if (isTextFilePart(part)) {
          const decoded = decodeDataUrlToUtf8(part.url);
          if (decoded !== null) {
            const lang = detectCodeFenceLang(part.filename);
            parts.push({
              type: "text",
              text: `\n[Ekli Dosya: ${part.filename ?? "belge.txt"}]\n\`\`\`${lang}\n${decoded}\n\`\`\`\n`,
            });
          }
          continue;
        }

        if (isBinaryMultimodalPart(part)) {
          if (allowBinaryMultimodal) {
            parts.push(part);
          } else {
            parts.push({
              type: "text",
              text: `[Ekli dosya: ${part.filename ?? part.mediaType}]`,
            });
          }
          continue;
        }
      }

      parts.push(part);
    }

    return {
      role: msg.role,
      parts,
      metadata: msg.metadata,
    };
  });
}

export async function POST(request: Request) {
  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > MAX_REQUEST_BYTES) {
      return Response.json(
        { error: "İstek boyutu çok büyük (maksimum 10 MB)." },
        { status: 413 }
      );
    }

    const rawBody = await request.json();
    const parsed = chatRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return Response.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Geçersiz sohbet isteği gönderildi.",
        },
        { status: 400 }
      );
    }

    const {
      messages: rawMessages,
      modelId,
      systemPrompt,
      conversationId,
      isRegenerate,
      webSearchMode,
    } = parsed.data;
    const uiMessages = rawMessages as UIMessage[];

    // Guard against oversized individual messages or excessive file attachments
    const latestMessage = uiMessages[uiMessages.length - 1];
    if (latestMessage) {
      const latestText = extractTextFromUIMessage(latestMessage);
      if (latestText.length > MAX_SINGLE_MESSAGE_CHARS) {
        return Response.json(
          {
            error: `Mesaj çok uzun (en fazla ${MAX_SINGLE_MESSAGE_CHARS.toLocaleString("tr-TR")} karakter).`,
          },
          { status: 400 }
        );
      }
      const latestFiles = Array.isArray(latestMessage.parts)
        ? latestMessage.parts.filter((p) => p.type === "file")
        : [];
      if (latestFiles.length > MAX_FILES_PER_MESSAGE) {
        return Response.json(
          {
            error: `Tek mesajda en fazla ${MAX_FILES_PER_MESSAGE} dosya eklenebilir.`,
          },
          { status: 400 }
        );
      }
    }

    // Resolve Supabase session once (used for auth gate, Upstash tier & cloud persistence)
    const supabase = await createSupabaseServerClient().catch(() => null);
    let authUserId: string | null = null;
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
      authUserId = user?.id ?? null;
    }

    if (isAuthRequired() && !authUserId) {
      return Response.json(
        { error: "Sohbeti kullanmak için lütfen hesabınla giriş yap." },
        { status: 401 }
      );
    }

    // Upstash Redis sliding-window rate limit + daily global safety cap
    const rateLimit = await enforceRateLimit("chat", request, authUserId);
    const rateHeaders = buildRateLimitHeaders(rateLimit);

    if (!rateLimit.allowed) {
      const message =
        rateLimit.reason === "global_daily_cap"
          ? "Günlük sistem sohbet kotasına ulaşıldı. Kota gece yarısı (UTC) yenilenir."
          : `Sohbet istek limitine ulaştın (${rateLimit.limit} istek / ${rateLimit.windowLabel}). ${rateLimit.retryAfterSeconds} saniye sonra tekrar deneyebilirsin.${rateLimit.tier === "guest" ? " Giriş yaparak 2 kat daha yüksek kota kazanabilirsin." : ""}`;

      return Response.json(
        { error: message },
        {
          status: 429,
          headers: rateHeaders,
        }
      );
    }

    const hasBinaryMedia = uiMessages.some((m) =>
      Array.isArray(m.parts)
        ? m.parts.some((p) => p.type === "file" && isBinaryMultimodalPart(p))
        : false
    );

    let resolved = resolveLanguageModel(modelId);
    if (resolved.config.comingSoon) {
      return Response.json(
        {
          error: `${resolved.config.name} çok yakında kullanıma açılacak. Şimdilik diğer Vektor modellerini seçebilirsin.`,
        },
        { status: 400, headers: rateHeaders }
      );
    }
    if (
      hasBinaryMedia &&
      (!resolved.config.supportsVision || !resolved.config.supportsPdf)
    ) {
      resolved = resolveLanguageModel(VISION_FALLBACK_MODEL_ID);
    }

    const { config, model } = resolved;

    // Non-blocking daily usage telemetry in Upstash Redis
    void recordUsageMetric("chat", request, authUserId);

    // Live Internet Research (ChatGPT-style automatic or forced web search across all Vektor models)
    const lastUserMessage = [...uiMessages]
      .reverse()
      .find((m) => m.role === "user");
    const lastUserQuery = lastUserMessage
      ? extractTextFromUIMessage(lastUserMessage)
      : "";

    const webSearchResult = await runLiveWebSearch(
      lastUserQuery,
      webSearchMode
    ).catch(() => null);

    const baseSystemPrompt = buildDefaultSystemPrompt(config.name);
    const withCustomSystem = systemPrompt?.trim()
      ? `${baseSystemPrompt}\n\nKullanıcı Özel Talimatı:\n${systemPrompt.trim()}`
      : baseSystemPrompt;
    const effectiveSystem =
      webSearchResult &&
      webSearchResult.triggered &&
      (webSearchResult.sources.length > 0 ||
        webSearchResult.instantFacts.length > 0)
        ? `${withCustomSystem}${formatWebSearchSystemAddendum(webSearchResult)}`
        : withCustomSystem;

    let supabasePersistContext: {
      supabase: NonNullable<typeof supabase>;
      userId: string;
      conversationId: string;
    } | null = null;

    if (conversationId && supabase && authUserId) {
      try {
        if (isRegenerate) {
          supabasePersistContext = {
            supabase,
            userId: authUserId,
            conversationId,
          };
        } else {
          const lastMessage = uiMessages[uiMessages.length - 1];
          if (lastMessage?.role === "user") {
            const userText = extractTextFromUIMessage(lastMessage);
            const attachments = extractAttachmentMetadata(lastMessage);
            const contentToSave =
              userText ||
              (attachments.length > 0
                ? `[Ekli dosya: ${attachments.map((a) => a.filename).join(", ")}]`
                : "");

            if (contentToSave) {
              // Avoid duplicate user rows when mobile auto-retry or "Tekrar Dene" re-sends the turn
              const { data: latestRows } = await supabase
                .from("messages")
                .select("id, role, content")
                .eq("conversation_id", conversationId)
                .eq("user_id", authUserId)
                .order("created_at", { ascending: false })
                .limit(1);

              const latestRow = latestRows?.[0];
              const isDuplicateRetry =
                latestRow?.role === "user" &&
                latestRow.content.trim() === contentToSave.trim();

              if (isDuplicateRetry) {
                supabasePersistContext = {
                  supabase,
                  userId: authUserId,
                  conversationId,
                };
              } else {
                let insertResult = await supabase.from("messages").insert({
                  conversation_id: conversationId,
                  user_id: authUserId,
                  role: "user",
                  content: contentToSave,
                  model_id: config.id,
                  attachments,
                });

                if (insertResult.error) {
                  insertResult = await supabase.from("messages").insert({
                    conversation_id: conversationId,
                    user_id: authUserId,
                    role: "user",
                    content: contentToSave,
                    model_id: config.id,
                  });
                }

                if (!insertResult.error) {
                  supabasePersistContext = {
                    supabase,
                    userId: authUserId,
                    conversationId,
                  };
                }
              }
            }
          }
        }
      } catch {
        // Non-blocking fallback
      }
    }

    const sanitizedMessages = normalizeMessagesForProvider(
      uiMessages,
      Boolean(config.supportsVision)
    );

    const modelMessages = await convertToModelMessages(sanitizedMessages);

    let latestChunkedText = "";

    const result = streamText({
      model,
      system: effectiveSystem,
      messages: modelMessages,
      maxRetries: 2,
      ...(config.defaultMaxOutputTokens
        ? { maxOutputTokens: config.defaultMaxOutputTokens }
        : {}),
      onChunk: ({ chunk }) => {
        if (chunk.type === "text-delta" && chunk.text) {
          latestChunkedText += chunk.text;
        }
      },
    });

    // Next.js 16 after(): keeps Vercel serverless container alive after stream closes
    // so assistant reply ALWAYS finishes writing to Supabase (even if mobile screen locks)
    if (supabasePersistContext) {
      const ctx = supabasePersistContext;
      after(async () => {
        try {
          const fullText = (await Promise.resolve(result.text).catch(() => ""))
            .trim();
          const finalContent = fullText || latestChunkedText.trim();
          if (!finalContent) return;

          const { data: tail } = await ctx.supabase
            .from("messages")
            .select("id, role, content")
            .eq("conversation_id", ctx.conversationId)
            .eq("user_id", ctx.userId)
            .order("created_at", { ascending: false })
            .limit(1);

          const latest = tail?.[0];
          if (latest?.role === "assistant") {
            const existing = latest.content.trim();
            if (
              existing === finalContent ||
              (existing.length >= finalContent.length &&
                existing.startsWith(finalContent.slice(0, 40)))
            ) {
              return;
            }
            if (
              finalContent.length > existing.length &&
              finalContent.startsWith(existing.slice(0, 40))
            ) {
              await ctx.supabase
                .from("messages")
                .delete()
                .eq("id", latest.id)
                .eq("user_id", ctx.userId);
            }
          }

          await ctx.supabase.from("messages").insert({
            conversation_id: ctx.conversationId,
            user_id: ctx.userId,
            role: "assistant",
            content: finalContent,
            model_id: config.id,
          });
        } catch {
          // Non-blocking persistence error
        }
      });
    }

    return result.toUIMessageStreamResponse({
      sendReasoning: true,
      headers: {
        "X-Vektor-Model": config.id,
        "X-Vektor-Web-Search": webSearchResult?.triggered ? "1" : "0",
        "X-Vektor-Web-Sources": String(webSearchResult?.sources.length ?? 0),
        ...rateHeaders,
      },
      onError: (err) => formatProviderErrorTR(err),
    });
  } catch (error) {
    return Response.json(
      { error: formatProviderErrorTR(error) },
      { status: 500 }
    );
  }
}
