import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

const patchSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  modelId: z.string().min(1).max(120).optional(),
  systemPrompt: z.string().max(4000).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Geçersiz sohbet kimliği." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Bulut depolama şu an yapılandırılmamış." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Oturum gerekli." }, { status: 401 });
  }

  const { data: conversation, error: convError } = await supabase
    .from("conversations")
    .select("id, title, model_id, system_prompt, created_at, updated_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (convError || !conversation) {
    return NextResponse.json({ error: "Sohbet bulunamadı." }, { status: 404 });
  }

  let messagesResult = await supabase
    .from("messages")
    .select("id, role, content, model_id, attachments, created_at")
    .eq("conversation_id", id)
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  // Backward compatibility if attachments column wasn't migrated yet
  if (messagesResult.error) {
    messagesResult = await supabase
      .from("messages")
      .select("id, role, content, model_id, created_at")
      .eq("conversation_id", id)
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }) as typeof messagesResult;
  }

  const { data: messages, error: msgError } = messagesResult;

  if (msgError) {
    return NextResponse.json(
      { error: "Mesajlar yüklenemedi." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    conversation: {
      id: conversation.id,
      title: conversation.title,
      modelId: conversation.model_id,
      systemPrompt: conversation.system_prompt ?? "",
      createdAt: conversation.created_at,
      updatedAt: conversation.updated_at,
      messages: (messages ?? []).map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        modelId: m.model_id ?? conversation.model_id,
        attachments: Array.isArray(m.attachments) ? m.attachments : undefined,
        createdAt: m.created_at,
      })),
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Geçersiz sohbet kimliği." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Bulut depolama şu an yapılandırılmamış." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Oturum gerekli." }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Geçersiz güncelleme verisi." }, { status: 400 });
  }

  const updates: Record<string, string> = {};
  if (parsed.data.title !== undefined) updates.title = parsed.data.title;
  if (parsed.data.modelId !== undefined) updates.model_id = parsed.data.modelId;
  if (parsed.data.systemPrompt !== undefined) {
    updates.system_prompt = parsed.data.systemPrompt;
  }

  const { data, error } = await supabase
    .from("conversations")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id, title, model_id, system_prompt, created_at, updated_at")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: "Sohbet güncellenemedi." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    conversation: {
      id: data.id,
      title: data.title,
      modelId: data.model_id,
      systemPrompt: data.system_prompt ?? "",
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Geçersiz sohbet kimliği." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Bulut depolama şu an yapılandırılmamış." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Oturum gerekli." }, { status: 401 });
  }

  const { error } = await supabase
    .from("conversations")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: "Sohbet silinemedi." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
