import { NextResponse } from "next/server";
import { getQuotaSnapshot } from "@/lib/rate-limit/upstash";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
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

  const snapshot = await getQuotaSnapshot(request, userId);
  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
