import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_MODEL_ID } from "@/lib/ai/models";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const createConversationSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  modelId: z.string().min(1).max(120).optional(),
  systemPrompt: z.string().max(4000).optional(),
});

function isMissingTableError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const text = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  return (
    text.includes("42p01") ||
    text.includes("pgrst205") ||
    text.includes("does not exist") ||
    text.includes("could not find the table")
  );
}

export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({
      conversations: [],
      schemaReady: false,
    });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Oturum gerekli." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("conversations")
    .select("id, title, model_id, system_prompt, created_at, updated_at")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({
        conversations: [],
        schemaReady: false,
      });
    }
    return NextResponse.json(
      { error: "Sohbet geçmişi yüklenemedi." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    schemaReady: true,
    conversations: (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      modelId: row.model_id,
      systemPrompt: row.system_prompt ?? "",
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Bulut depolama şu an yapılandırılmamış.", schemaReady: false },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Oturum gerekli." }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = createConversationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Geçersiz sohbet verisi." },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("conversations")
    .insert({
      user_id: user.id,
      title: parsed.data.title ?? "Yeni Sohbet",
      model_id: parsed.data.modelId ?? DEFAULT_MODEL_ID,
      system_prompt: parsed.data.systemPrompt ?? "",
    })
    .select("id, title, model_id, system_prompt, created_at, updated_at")
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json(
        { error: "Veritabanı tabloları henüz oluşturulmamış.", schemaReady: false },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Yeni sohbet oluşturulamadı." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      conversation: {
        id: data.id,
        title: data.title,
        modelId: data.model_id,
        systemPrompt: data.system_prompt ?? "",
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      },
    },
    { status: 201 }
  );
}
