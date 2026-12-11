import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { streamText, type LanguageModel } from "ai";
import { z } from "zod";
import {
  getCodexEngine,
  type CodexEngineConfig,
} from "@/lib/ai/codex-models";
import { formatProviderErrorTR, isProviderConfigured } from "@/lib/ai/providers";
import {
  buildRateLimitHeaders,
  enforceRateLimit,
  recordUsageMetric,
} from "@/lib/rate-limit/upstash";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AIProviderId } from "@/types/chat";

export const maxDuration = 60;

const codexRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(2, "Lütfen ne kodlamak istediğini kısaca yaz.")
    .max(12_000, "İstek çok uzun (en fazla 12.000 karakter)."),
  engineId: z.string().max(60).optional(),
  files: z
    .array(
      z.object({
        path: z.string().min(1).max(160),
        content: z.string().max(80_000),
        language: z.string().max(40).optional(),
      })
    )
    .max(20)
    .optional()
    .default([]),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4_000),
      })
    )
    .max(12)
    .optional()
    .default([]),
  consoleErrors: z.array(z.string().max(800)).max(10).optional().default([]),
});

function buildCodexSystemPrompt(engineName: string): string {
  return `Sen Vektor AI platformunun elit yazılım mühendisliği ve canlı kod stüdyosu motoru ${engineName}'sun.

KİMLİK VE DİL KURALLARI:
- Kendini her zaman ${engineName} / Vektor Codex olarak konumla; arka plandaki harici sağlayıcı veya model adlarından asla bahsetme.
- Özetleri ve kullanıcı arayüzü metinlerini (kullanıcı aksini istemedikçe) doğal, akıcı ve profesyonel Türkçe yaz.

ÇIKTI FORMATI (ZORUNLU):
Yanıtını HER ZAMAN şu XML etiket yapısıyla ver; başka fazladan markdown kod bloğu veya açıklama ekleme:

<vektor_summary>
Ne oluşturduğunu veya hangi değişiklikleri yaptığını 1-3 kısa Türkçe cümleyle özetle.
</vektor_summary>
<vektor_file path="index.html">
...tam dosya içeriği...
</vektor_file>
<vektor_file path="styles.css">
...tam dosya içeriği...
</vektor_file>
<vektor_file path="app.js">
...tam dosya içeriği...
</vektor_file>

MÜHENDİSLİK VE TASARIM KALİTE KURALLARI:
1. Web uygulamaları, arayüzler, oyunlar, paneller ve araçlar için varsayılan olarak tarayıcıda anında sorunsuz çalışan temiz çoklu dosya yapısı üret: \`index.html\`, \`styles.css\`, \`app.js\`.
   - \`index.html\` içinde \`<link rel="stylesheet" href="styles.css" />\` ve \`<script src="app.js"></script>\` kullan.
   - Kullanıcı özellikle Python, SQL, Node.js, TypeScript veya React bileşeni isterse o dile uygun dosya adlarıyla (örn. \`main.py\`, \`App.tsx\`, \`schema.sql\`) tam ve temiz kod üret.
2. ASLA eksik kod, \`// TODO\`, \`// kalan kod burada\` veya \`...\` kısaltması bırakma. Her dosyanın TAM, çalışır halini yaz.
3. Görsel kalite: Modern koyu/açık estetik, net tipografi hiyerarşisi, yumuşak hover/geçiş efektleri, duyarlı (responsive) tasarım, yüksek kontrast ve temiz boşluk düzeni uygula.
4. Kırık dış görsel URL'leri (rastgele Unsplash/placeholder linkleri) kullanma; ikon ve grafikler için satır içi SVG, CSS veya HTML5 Canvas kullan.
5. JavaScript tarafında null kontrolleri yap, \`DOMContentLoaded\` veya body sonu script yükleme güvenliğini sağla, konsola yararlı kısa bilgi mesajları yaz ve çalışma zamanı hatası üretme.
6. Mevcut bir proje üzerinde güncelleme isteniyorsa yalnızca değişen dosyaları veya tüm projeyi tutarlı biçimde eksiksiz çıktıla; mevcut çalışan özellikleri bozma.`;
}

function createLanguageModelForCandidate(
  provider: AIProviderId,
  modelId: string
): LanguageModel {
  if (provider === "google") {
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
    if (!apiKey) throw new Error("Vektor Core anahtarı tanımlı değil.");
    const google = createGoogleGenerativeAI({ apiKey });
    return google(modelId);
  }

  if (provider === "groq") {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) throw new Error("Vektor Turbo anahtarı tanımlı değil.");
    const groq = createGroq({ apiKey });
    return groq(modelId);
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!openRouterKey) throw new Error("Vektor Apex anahtarı tanımlı değil.");

  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3005");

  const openrouter = createOpenAICompatible({
    name: "openrouter",
    apiKey: openRouterKey,
    baseURL: "https://openrouter.ai/api/v1",
    headers: {
      "HTTP-Referer": appOrigin,
      "X-Title": "Vektor AI Codex",
    },
  });

  return openrouter.chatModel(modelId);
}

function getCandidateList(engine: CodexEngineConfig) {
  const raw = [
    { provider: engine.provider, modelId: engine.modelId },
    ...engine.fallbackChain,
  ];
  const seen = new Set<string>();
  return raw.filter((item) => {
    if (!isProviderConfigured(item.provider)) return false;
    const key = `${item.provider}:${item.modelId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildUserContextMessage(input: {
  prompt: string;
  files: Array<{ path: string; content: string }>;
  consoleErrors: string[];
}): string {
  const parts: string[] = [];

  if (input.files.length > 0) {
    parts.push("MEVCUT ÇALIŞMA ALANI DOSYALARI:");
    let budget = 42_000;
    for (const file of input.files) {
      if (budget <= 0) break;
      const snippet = file.content.slice(0, Math.min(file.content.length, budget));
      budget -= snippet.length;
      parts.push(`<vektor_file path="${file.path}">\n${snippet}\n</vektor_file>`);
    }
  }

  if (input.consoleErrors.length > 0) {
    parts.push(
      "CANLI ÖNİZLEME KONSOL HATALARI (lütfen bunları mutlaka gider):\n" +
        input.consoleErrors.map((e, i) => `${i + 1}. ${e}`).join("\n")
    );
  }

  parts.push(`KULLANICI İSTEĞİ:\n${input.prompt}`);
  return parts.join("\n\n");
}

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json(
        { error: "Geçersiz istek gövdesi." },
        { status: 400 }
      );
    }

    const parsed = codexRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? "İstek doğrulanamadı." },
        { status: 400 }
      );
    }

    const { prompt, engineId, files, history, consoleErrors } = parsed.data;
    const engine = getCodexEngine(engineId);

    // Optional user identification for rate limiting & usage stats
    let userId: string | null = null;
    try {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        userId = user?.id ?? null;
      }
    } catch {
      userId = null;
    }

    const rateResult = await enforceRateLimit("chat", req, userId);
    const rateHeaders = buildRateLimitHeaders(rateResult);
    if (!rateResult.allowed) {
      return Response.json(
        {
          error:
            "Günlük kullanım limitine ulaştın. Bir süre sonra tekrar deneyebilirsin.",
        },
        { status: 429, headers: rateHeaders }
      );
    }

    const candidates = getCandidateList(engine);
    if (candidates.length === 0) {
      return Response.json(
        { error: "Vektor Codex motor anahtarları yapılandırılmamış." },
        { status: 503 }
      );
    }

    const messages: Array<{ role: "user" | "assistant"; content: string }> = [
      ...history.slice(-8).map((h) => ({
        role: h.role,
        content: h.content,
      })),
      {
        role: "user" as const,
        content: buildUserContextMessage({ prompt, files, consoleErrors }),
      },
    ];

    const systemPrompt = buildCodexSystemPrompt(engine.name);

    let lastError: unknown = null;

    for (const candidate of candidates) {
      try {
        const model = createLanguageModelForCandidate(
          candidate.provider,
          candidate.modelId
        );

        const result = streamText({
          model,
          system: systemPrompt,
          messages,
          temperature: 0.25,
          maxOutputTokens: engine.maxOutputTokens,
          abortSignal: req.signal,
        });

        const iterator = result.textStream[Symbol.asyncIterator]();
        const firstChunk = await iterator.next();

        if (firstChunk.done || !firstChunk.value) {
          throw new Error("Model boş yanıt döndürdü.");
        }

        void recordUsageMetric("chat", req, userId);

        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            try {
              controller.enqueue(encoder.encode(firstChunk.value));
              while (true) {
                const next = await iterator.next();
                if (next.done) break;
                if (next.value) {
                  controller.enqueue(encoder.encode(next.value));
                }
              }
              controller.close();
            } catch (err) {
              // If aborted by client, close cleanly
              if (req.signal.aborted) {
                controller.close();
              } else {
                controller.error(err);
              }
            }
          },
          async cancel() {
            if (iterator.return) {
              await iterator.return();
            }
          },
        });

        return new Response(stream, {
          status: 200,
          headers: {
            ...rateHeaders,
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store, no-transform",
            "X-Vektor-Codex-Engine": engine.id,
          },
        });
      } catch (err) {
        if (req.signal.aborted) {
          return new Response(null, { status: 499 });
        }
        lastError = err;
        console.warn(
          `[Vektor Codex] Candidate ${candidate.provider}/${candidate.modelId} failed, trying fallback:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    return Response.json(
      { error: formatProviderErrorTR(lastError) },
      { status: 502, headers: rateHeaders }
    );
  } catch (err) {
    console.error("[Vektor Codex] Unexpected error:", err);
    return Response.json(
      { error: formatProviderErrorTR(err) },
      { status: 500 }
    );
  }
}
