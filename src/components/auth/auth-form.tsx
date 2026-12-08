"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle,
  EnvelopeSimple,
  Eye,
  EyeSlash,
  LockKey,
  SignIn,
  SpinnerGap,
  UserPlus,
  WarningCircle,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type AuthMode = "login" | "register";

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "E-posta adresi veya şifre hatalı.";
  }
  if (lower.includes("email not confirmed")) {
    return "Giriş yapmadan önce e-posta adresindeki doğrulama bağlantısına tıklaman gerekiyor.";
  }
  if (lower.includes("user already registered")) {
    return "Bu e-posta adresiyle zaten bir hesap mevcut. Giriş yapmayı deneyebilirsin.";
  }
  if (lower.includes("password should be at least")) {
    return "Şifre en az 6 karakter uzunluğunda olmalıdır.";
  }
  if (lower.includes("rate limit")) {
    return "Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar dene.";
  }
  return message;
}

export function AuthForm({
  initialError,
  requireAuth = false,
}: {
  initialError?: string;
  requireAuth?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initialError === "auth_callback_failed"
      ? "E-posta doğrulama bağlantısı geçersiz veya süresi dolmuş."
      : null
  );
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Lütfen geçerli bir e-posta adresi gir.");
      return;
    }

    if (password.length < 6) {
      setError("Şifren en az 6 karakter olmalı.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Vektor Bulut kimlik servisi şu an yapılandırılmamış.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          setError(translateAuthError(signInError.message));
          return;
        }
        router.push("/");
        router.refresh();
      } else {
        const redirectTo =
          typeof window !== "undefined"
            ? `${window.location.origin}/auth/callback`
            : undefined;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: redirectTo,
          },
        });
        if (signUpError) {
          setError(translateAuthError(signUpError.message));
          return;
        }
        if (data.session) {
          router.push("/");
          router.refresh();
        } else {
          setSuccess(
            "Hesabın oluşturuldu. E-posta kutuna gelen doğrulama bağlantısına tıklayarak giriş yapabilirsin."
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-6 flex items-center justify-between">
        {requireAuth ? (
          <span className="text-xs font-medium text-slate-400">
            Üye girişi gerekli
          </span>
        ) : (
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-slate-400 transition-colors hover:bg-[#131c2e] hover:text-slate-100"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Sohbete dön</span>
          </Link>
        )}
        <span className="rounded-full border border-[#22304b] bg-[#0f1728] px-2.5 py-1 font-mono text-[11px] text-slate-400">
          Vektor Bulut Kimlik
        </span>
      </div>

      <div className="rounded-2xl border border-[#1e2b45] bg-[#0d1424]/95 p-7 shadow-2xl shadow-black/50 backdrop-blur-sm">
        <div className="mb-6 flex items-center gap-3">
          <VektorLogo size={38} />
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-50">
              Vektor AI
            </h1>
            <p className="text-xs text-slate-400">
              Sohbet geçmişini bulutta senkronize et
            </p>
          </div>
        </div>

        <div
          className="mb-6 grid grid-cols-2 rounded-xl border border-[#1e2b45] bg-[#090d16] p-1"
          role="tablist"
          aria-label="Hesap işlemi seçimi"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => {
              setMode("login");
              setError(null);
              setSuccess(null);
            }}
            className={cn(
              "flex cursor-pointer items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors",
              mode === "login"
                ? "bg-[#162138] text-slate-50 shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            )}
          >
            <SignIn size={16} aria-hidden="true" />
            <span>Giriş Yap</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => {
              setMode("register");
              setError(null);
              setSuccess(null);
            }}
            className={cn(
              "flex cursor-pointer items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors",
              mode === "register"
                ? "bg-[#162138] text-slate-50 shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            )}
          >
            <UserPlus size={16} aria-hidden="true" />
            <span>Kayıt Ol</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="vektor-email"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              E-posta adresi
            </label>
            <div className="relative">
              <EnvelopeSimple
                size={17}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-500"
              />
              <input
                id="vektor-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ornek@alanadi.com"
                className="w-full rounded-xl border border-[#243352] bg-[#090d16] py-2.5 pr-3.5 pl-10 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="vektor-password"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Şifre
            </label>
            <div className="relative">
              <LockKey
                size={17}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-500"
              />
              <input
                id="vektor-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="En az 6 karakter"
                className="w-full rounded-xl border border-[#243352] bg-[#090d16] py-2.5 pr-11 pl-10 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-sky-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Şifreyi gizle" : "Şifreyi göster"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-md p-1.5 text-slate-400 transition-colors hover:bg-[#17223a] hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeSlash size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-red-200"
            >
              <WarningCircle
                size={16}
                className="mt-0.5 shrink-0 text-red-400"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200"
            >
              <CheckCircle
                size={16}
                className="mt-0.5 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <span>{success}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <SpinnerGap
                  size={17}
                  className="animate-spin"
                  aria-hidden="true"
                />
                <span>İşleniyor...</span>
              </>
            ) : mode === "login" ? (
              <span>Giriş Yap</span>
            ) : (
              <span>Hesap Oluştur</span>
            )}
          </button>
        </form>

        <div className="mt-5 space-y-2 border-t border-[#1c2841] pt-4 text-center">
          {!requireAuth && (
            <p className="text-xs text-slate-400">
              Hesap açmadan denemek ister misin?{" "}
              <Link
                href="/"
                className="font-medium text-sky-400 transition-colors hover:text-sky-300"
              >
                Misafir modunda devam et
              </Link>
            </p>
          )}
          <p className="text-[11px] leading-relaxed text-slate-500">
            Hesabın Vektor Bulut güvenliği ile korunur; sohbet geçmişin yalnızca
            sana özel şifreli olarak saklanır.
          </p>
        </div>
      </div>
    </div>
  );
}
