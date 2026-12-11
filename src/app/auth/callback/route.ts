import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isUserPhoneCompleted } from "@/lib/auth/phone";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "/";
  const safeNext = next.startsWith("/") ? next : "/";

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/auth?error=auth_callback_failed`);
  }

  let sessionEstablished = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      sessionEstablished = true;
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error) {
      sessionEstablished = true;
    }
  }

  if (sessionEstablished) {
    const {
      data: { user },
    } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

    if (user && !isUserPhoneCompleted(user)) {
      return NextResponse.redirect(`${origin}/auth?step=verify-phone`);
    }
    return NextResponse.redirect(`${origin}${safeNext}`);
  }

  return NextResponse.redirect(`${origin}/auth?error=auth_callback_failed`);
}
