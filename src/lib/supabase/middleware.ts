import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isUserPhoneCompleted } from "@/lib/auth/phone";

export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  const pathname = request.nextUrl.pathname;
  const isPublicOrApi =
    pathname.startsWith("/auth") ||
    pathname.startsWith("/api/") ||
    pathname === "/robots.txt" ||
    pathname === "/opengraph-image" ||
    pathname === "/icon.svg";

  const requireAuth =
    process.env.REQUIRE_AUTH?.trim().toLowerCase() === "true";

  if (requireAuth && !user && !isPublicOrApi) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/auth";
    return NextResponse.redirect(loginUrl);
  }

  // Enforce mandatory phone completion (SMS OTP when gateway active, phone save in free hybrid mode)
  if (user && !isUserPhoneCompleted(user) && !isPublicOrApi) {
    const verifyPhoneUrl = request.nextUrl.clone();
    verifyPhoneUrl.pathname = "/auth";
    verifyPhoneUrl.searchParams.set("step", "verify-phone");
    return NextResponse.redirect(verifyPhoneUrl);
  }

  return supabaseResponse;
}
