import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

const syncMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(60_000),
  modelId: z.string().max(120).optional(),
});

/**
 * Idempotent message sync endpoint for mobile resilience:
 * Ensures assistant (or user) messages are never lost if a mobile screen locks
 * mid-stream or a serverless stream closes before background persistence finishes.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Geçersiz sohbet kimliği." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Bulut depolama şu an yapılandırılmamış." },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Oturum gerekli." }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = syncMessageSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Geçersiz mesaj verisi." },
      { status: 400 }
    );
  }

  const { role, content, modelId } = parsed.data;

  // Verify conversation ownership
  const { data: conv } = await supabase
    .from("conversations")
    .select("id")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (!conv) {
    return NextResponse.json({ error: "Sohbet bulunamadı." }, { status: 404 });
  }

  // Check latest 2 messages in this conversation to avoid duplicates
  const { data: recent } = await supabase
    .from("messages")
    .select("id, role, content")
    .eq("conversation_id", id)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(2);

  const latest = recent?.[0];

  if (latest && latest.role === role) {
    const existingTrimmed = latest.content.trim();
    const incomingTrimmed = content.trim();

    // Exact match or server already holds equal/longer version -> no-op
    if (
      existingTrimmed === incomingTrimmed ||
      (existingTrimmed.length >= incomingTrimmed.length &&
        existingTrimmed.startsWith(incomingTrimmed.slice(0, 40)))
    ) {
      return NextResponse.json({ ok: true, status: "already_saved" });
    }

    // Incoming version is a more complete continuation of a partial stream save ->
    // delete partial row (covered by messages_delete_own RLS) and insert complete row
    if (
      incomingTrimmed.length > existingTrimmed.length &&
      incomingTrimmed.startsWith(existingTrimmed.slice(0, 40))
    ) {
      await supabase
        .from("messages")
        .delete()
        .eq("id", latest.id)
        .eq("user_id", user.id);

      const { error: replaceErr } = await supabase.from("messages").insert({
        conversation_id: id,
        user_id: user.id,
        role,
        content: incomingTrimmed,
        model_id: modelId,
      });

      if (replaceErr) {
        return NextResponse.json(
          { error: "Mesaj güncellenemedi." },
          { status: 500 }
        );
      }

      return NextResponse.json({ ok: true, status: "replaced_partial" });
    }
  }

  const { error: insertError } = await supabase.from("messages").insert({
    conversation_id: id,
    user_id: user.id,
    role,
    content: content.trim(),
    model_id: modelId,
  });

  if (insertError) {
    return NextResponse.json(
      { error: "Mesaj kaydedilemedi." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, status: "inserted" });
}
