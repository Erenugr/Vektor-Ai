import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import {
  isSmsVerificationRequired,
  isUserPhoneCompleted,
} from "@/lib/auth/phone";
import { isAuthRequired } from "@/lib/rate-limit/upstash";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; step?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const smsRequired = isSmsVerificationRequired();

  let signedInEmail = "";
  let pendingPhone = "";
  let forcePhoneStep = false;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      if (isUserPhoneCompleted(user)) {
        redirect("/");
      }
      forcePhoneStep = true;
      signedInEmail = user.email ?? "";
      const metaPhone =
        user.user_metadata?.pending_phone ?? user.user_metadata?.verified_phone;
      pendingPhone =
        typeof metaPhone === "string" && metaPhone.trim()
          ? metaPhone.trim()
          : (user.phone ?? "");
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#090d16] px-4 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.09),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(34,197,94,0.07),_transparent_50%)]"
      />
      <div className="relative z-10 flex w-full justify-center">
        <AuthForm
          initialError={params.error}
          requireAuth={isAuthRequired()}
          smsRequired={smsRequired}
          initialStep={
            forcePhoneStep || params.step === "verify-phone"
              ? "verify-phone"
              : "credentials"
          }
          initialEmail={signedInEmail}
          initialPhone={pendingPhone}
        />
      </div>
    </main>
  );
}
