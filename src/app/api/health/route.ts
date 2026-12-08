import { NextResponse } from "next/server";
import { isProviderConfigured } from "@/lib/ai/providers";
import { pingUpstashRedis } from "@/lib/rate-limit/upstash";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const providers = {
    google: isProviderConfigured("google"),
    groq: isProviderConfigured("groq"),
    openrouter: isProviderConfigured("openrouter"),
  };

  const cloudflareConfigured = Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() &&
      process.env.CLOUDFLARE_API_TOKEN?.trim()
  );

  let supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  let schemaReady = false;
  let authenticated = false;

  const [upstash] = await Promise.all([
    pingUpstashRedis(),
    (async () => {
      try {
        const supabase = await createSupabaseServerClient();
        if (supabase) {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          authenticated = Boolean(user);

          const { error } = await supabase
            .from("conversations")
            .select("id")
            .limit(1);

          if (!error) {
            schemaReady = true;
          } else {
            const msg = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
            const isMissingTable =
              msg.includes("42p01") ||
              msg.includes("pgrst205") ||
              msg.includes("does not exist") ||
              msg.includes("could not find the table");
            schemaReady = !isMissingTable;
          }
        } else {
          supabaseConfigured = false;
        }
      } catch {
        schemaReady = false;
      }
    })(),
  ]);

  return NextResponse.json(
    {
      ok: providers.google || providers.groq || providers.openrouter,
      phase: 4,
      features: {
        multimodal: providers.google,
        textFileUploads: true,
        promptLibrary: true,
        commandPalette: true,
        exportConversation: true,
        editAndBranchMessage: true,
        imageStudio: cloudflareConfigured,
        youtubeStudio: true,
        rateLimitProtection: upstash.connected,
      },
      providers,
      cloudflare: {
        configured: cloudflareConfigured,
      },
      upstash,
      supabase: {
        configured: supabaseConfigured,
        authenticated,
        schemaReady,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
