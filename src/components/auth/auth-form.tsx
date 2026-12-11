"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowClockwise,
  ArrowLeft,
  CheckCircle,
  DeviceMobile,
  EnvelopeSimple,
  Eye,
  EyeSlash,
  Key,
  LockKey,
  ShieldCheck,
  SignIn,
  SignOut,
  SpinnerGap,
  UserPlus,
  WarningCircle,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import {
  COUNTRY_DIAL_OPTIONS,
  hasUserSavedPhone,
  isUserPhoneVerified,
  normalizeE164Phone,
} from "@/lib/auth/phone";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type AuthMode = "login" | "register";
type LoginMethod = "email" | "phone";
type AuthStep = "credentials" | "verify-email" | "verify-phone";
type SmsVerifyMode = "custom_gateway" | "supabase_native";

function GoogleMarkSvg() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.24 1.26-.97 2.33-2.06 3.05l3.33 2.58c1.94-1.79 3.06-4.43 3.06-7.55 0-.73-.07-1.43-.19-2.1H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 4.97-.9 6.63-2.43l-3.33-2.58c-.9.6-2.05.96-3.3.96-2.54 0-4.69-1.71-5.46-4.02H3.1v2.66A9.99 9.99 0 0 0 12 22z"
      />
      <path
        fill="#FBBC05"
        d="M6.54 13.93A6.01 6.01 0 0 1 6.22 12c0-.67.12-1.32.32-1.93V7.41H3.1A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.1 4.59l3.44-2.66z"
      />
      <path
        fill="#4285F4"
        d="M12 6.05c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.96 3.06 14.7 2 12 2A9.99 9.99 0 0 0 3.1 7.41l3.44 2.66C7.31 7.76 9.46 6.05 12 6.05z"
      />
    </svg>
  );
}

function parseInitialPhone(raw?: string): { dialCode: string; local: string } {
  const cleaned = (raw ?? "").trim();
  if (!cleaned) return { dialCode: "+90", local: "" };
  for (const opt of COUNTRY_DIAL_OPTIONS) {
    if (cleaned.startsWith(opt.code)) {
      return {
        dialCode: opt.code,
        local: cleaned.slice(opt.code.length),
      };
    }
  }
  return { dialCode: "+90", local: cleaned };
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "E-posta adresi veya şifre hatalı.";
  }
  if (lower.includes("email not confirmed")) {
    return "E-posta adresin henüz doğrulanmamış. Lütfen e-postana gönderilen doğrulama kodunu gir.";
  }
  if (lower.includes("user already registered")) {
    return "Bu e-posta adresiyle zaten bir hesap mevcut. Giriş yap sekmesini kullanabilirsin.";
  }
  if (
    lower.includes("phone") &&
    (lower.includes("already") || lower.includes("exists"))
  ) {
    return "Bu cep telefonu numarası başka bir hesaba kayıtlı.";
  }
  if (lower.includes("password should be at least")) {
    return "Şifre en az 6 karakter uzunluğunda olmalıdır.";
  }
  if (
    lower.includes("token has expired") ||
    lower.includes("otp_expired") ||
    lower.includes("invalid") && lower.includes("token")
  ) {
    return "Girdiğin doğrulama kodu hatalı veya süresi dolmuş.";
  }
  if (
    lower.includes("sms") &&
    (lower.includes("provider") ||
      lower.includes("unsupported") ||
      lower.includes("not enabled") ||
      lower.includes("phone_provider_disabled"))
  ) {
    return "SMS gönderim servisi henüz panelde aktif edilmemiş. Yönetici panelinden SMS sağlayıcısını (Netgsm / Twilio) etkinleştir.";
  }
  if (
    lower.includes("provider is not enabled") ||
    lower.includes("unsupported provider")
  ) {
    return "Seçilen giriş yöntemi (Google / SMS) henüz yönetim panelinde etkinleştirilmemiş.";
  }
  if (lower.includes("rate limit") || lower.includes("over_sms_send_rate_limit") || lower.includes("over_email_send_rate_limit")) {
    return "Çok sık kod istendi. Lütfen 60 saniye bekleyip tekrar dene.";
  }
  return message;
}

export interface AuthFormProps {
  initialError?: string;
  requireAuth?: boolean;
  smsRequired?: boolean;
  initialStep?: AuthStep;
  initialEmail?: string;
  initialPhone?: string;
}

export function AuthForm({
  initialError,
  requireAuth = false,
  smsRequired = false,
  initialStep = "credentials",
  initialEmail = "",
  initialPhone = "",
}: AuthFormProps) {
  const router = useRouter();
  const parsedPhone = parseInitialPhone(initialPhone);

  const [step, setStep] = useState<AuthStep>(initialStep);
  const [mode, setMode] = useState<AuthMode>("login");
  const [loginMethod, setLoginMethod] = useState<LoginMethod>("email");

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [dialCode, setDialCode] = useState(parsedPhone.dialCode);
  const [phoneInput, setPhoneInput] = useState(parsedPhone.local);
  const [verifiedE164, setVerifiedE164] = useState<string>(
    initialPhone.startsWith("+") ? initialPhone : ""
  );

  const [emailOtp, setEmailOtp] = useState("");
  const [smsOtp, setSmsOtp] = useState("");
  const [smsSent, setSmsSent] = useState(false);
  const [smsVerifyMode, setSmsVerifyMode] =
    useState<SmsVerifyMode>("supabase_native");

  const [loginPhoneSmsSent, setLoginPhoneSmsSent] = useState(false);
  const [loginPhoneE164, setLoginPhoneE164] = useState("");
  const [loginPhoneCode, setLoginPhoneCode] = useState("");

  const [cooldownSec, setCooldownSec] = useState(0);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initialError === "auth_callback_failed"
      ? "Doğrulama oturumu tamamlanamadı veya süresi doldu. Lütfen tekrar dene."
      : null
  );
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSec((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSec]);

  const activeDialOption =
    COUNTRY_DIAL_OPTIONS.find((c) => c.code === dialCode) ??
    COUNTRY_DIAL_OPTIONS[0];

  async function handleGoogleOAuth() {
    setError(null);
    setSuccess(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Vektor Bulut kimlik servisi şu an yapılandırılmamış.");
      return;
    }

    setOauthLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            access_type: "offline",
            prompt: "select_account",
          },
        },
      });
      if (oauthErr) {
        setError(translateAuthError(oauthErr.message));
        setOauthLoading(false);
      }
    } catch {
      setError("Google yönlendirmesi başlatılamadı. Lütfen tekrar dene.");
      setOauthLoading(false);
    }
  }

  async function saveMandatoryPhoneDirect(
    overrideDial?: string,
    overrideLocal?: string
  ): Promise<boolean> {
    const res = await fetch("/api/auth/phone/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dialCode: overrideDial ?? dialCode,
        phone: overrideLocal ?? phoneInput,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      setError(data.error ?? "Telefon numarası kaydedilemedi.");
      return false;
    }
    return true;
  }

  async function triggerPhoneVerificationSms(
    overrideDial?: string,
    overrideLocal?: string
  ): Promise<boolean> {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Vektor Bulut kimlik servisi şu an yapılandırılmamış.");
      return false;
    }

    const { e164, error: phoneErr } = normalizeE164Phone(
      overrideDial ?? dialCode,
      overrideLocal ?? phoneInput
    );
    if (!e164) {
      setError(phoneErr ?? "Lütfen geçerli bir cep telefonu numarası gir.");
      return false;
    }

    const apiRes = await fetch("/api/auth/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dialCode: overrideDial ?? dialCode,
        phone: overrideLocal ?? phoneInput,
      }),
    });

    const apiData = (await apiRes.json().catch(() => ({}))) as {
      ok?: boolean;
      mode?: SmsVerifyMode;
      phone?: string;
      error?: string;
    };

    if (!apiRes.ok) {
      setError(apiData.error ?? "SMS doğrulama kodu gönderilemedi.");
      return false;
    }

    if (apiData.mode === "custom_gateway") {
      setSmsVerifyMode("custom_gateway");
      setVerifiedE164(apiData.phone ?? e164);
      setSmsSent(true);
      setCooldownSec(45);
      setSuccess(
        `${apiData.phone ?? e164} numarasına 6 haneli SMS doğrulama kodu gönderildi.`
      );
      return true;
    }

    // Supabase Native Phone Auth mode
    const { error: updatePhoneErr } = await supabase.auth.updateUser({
      phone: e164,
    });

    if (updatePhoneErr) {
      setError(translateAuthError(updatePhoneErr.message));
      return false;
    }

    setSmsVerifyMode("supabase_native");
    setVerifiedE164(e164);
    setSmsSent(true);
    setCooldownSec(60);
    setSuccess(`${e164} numarasına 6 haneli SMS doğrulama kodu gönderildi.`);
    return true;
  }

  async function handleCredentialsSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Vektor Bulut kimlik servisi şu an yapılandırılmamış.");
      return;
    }

    // 1. LOGIN FLOW
    if (mode === "login") {
      if (loginMethod === "phone") {
        setLoading(true);
        try {
          if (!loginPhoneSmsSent) {
            const { e164, error: pErr } = normalizeE164Phone(
              dialCode,
              phoneInput
            );
            if (!e164) {
              setError(pErr ?? "Lütfen geçerli bir cep telefonu gir.");
              return;
            }
            const { error: otpErr } = await supabase.auth.signInWithOtp({
              phone: e164,
            });
            if (otpErr) {
              setError(translateAuthError(otpErr.message));
              return;
            }
            setLoginPhoneE164(e164);
            setLoginPhoneSmsSent(true);
            setCooldownSec(60);
            setSuccess(`${e164} numarasına SMS giriş kodu gönderildi.`);
            return;
          }

          const cleanCode = loginPhoneCode.replace(/\D/g, "");
          if (cleanCode.length < 6 || cleanCode.length > 8) {
            setError("Lütfen telefonuna gelen doğrulama kodunu eksiksiz gir.");
            return;
          }

          const { error: verifyErr } = await supabase.auth.verifyOtp({
            phone: loginPhoneE164,
            token: cleanCode,
            type: "sms",
          });
          if (verifyErr) {
            setError(translateAuthError(verifyErr.message));
            return;
          }
          router.push("/");
          router.refresh();
          return;
        } finally {
          setLoading(false);
        }
      }

      // Email + Password Login
      const trimmedEmail = email.trim();
      if (!trimmedEmail || !trimmedEmail.includes("@")) {
        setError("Lütfen geçerli bir e-posta adresi gir.");
        return;
      }
      if (password.length < 6) {
        setError("Şifren en az 6 karakter olmalı.");
        return;
      }

      setLoading(true);
      try {
        const { data, error: signInError } =
          await supabase.auth.signInWithPassword({
            email: trimmedEmail,
            password,
          });

        if (signInError) {
          if (signInError.message.toLowerCase().includes("email not confirmed")) {
            await supabase.auth
              .resend({ type: "signup", email: trimmedEmail })
              .catch(() => null);
            setStep("verify-email");
            setCooldownSec(60);
            setSuccess(
              "E-posta adresin henüz doğrulanmamış. E-postana yeni bir doğrulama kodu gönderdik."
            );
            return;
          }
          setError(translateAuthError(signInError.message));
          return;
        }

        const phoneCompleted = smsRequired
          ? isUserPhoneVerified(data.user)
          : hasUserSavedPhone(data.user);

        if (data.user && !phoneCompleted) {
          const metaPhone =
            data.user.user_metadata?.pending_phone ??
            data.user.user_metadata?.verified_phone;
          if (typeof metaPhone === "string" && metaPhone.trim()) {
            const p = parseInitialPhone(metaPhone);
            setDialCode(p.dialCode);
            setPhoneInput(p.local);
            setVerifiedE164(metaPhone);
          }
          setStep("verify-phone");
          setSuccess(
            smsRequired
              ? "Giriş başarılı. Hesabını tamamlamak için cep telefonu SMS doğrulamasını tamamla."
              : "Giriş başarılı. Son adım olarak zorunlu cep telefonu numaranı kaydet."
          );
          return;
        }

        router.push("/");
        router.refresh();
      } finally {
        setLoading(false);
      }
      return;
    }

    // 2. REGISTER FLOW (Email + Mandatory Phone + Password -> Email OTP -> SMS OTP)
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Lütfen geçerli bir e-posta adresi gir.");
      return;
    }

    const { e164, error: phoneValidationError } = normalizeE164Phone(
      dialCode,
      phoneInput
    );
    if (!e164) {
      setError(
        phoneValidationError ?? "Kayıt olmak için cep telefonu numarası zorunludur."
      );
      return;
    }

    if (password.length < 6) {
      setError("Şifren en az 6 karakter olmalı.");
      return;
    }

    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            pending_phone: e164,
            phone_verified: false,
          },
        },
      });

      if (signUpError) {
        setError(translateAuthError(signUpError.message));
        return;
      }

      // Supabase anti-enumeration: when email is ALREADY registered in auth.users,
      // signUp returns error=null with identities=[] and sends ZERO email!
      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        // Send a real 6-digit login/verification OTP via signInWithOtp instead
        const { error: otpFallbackErr } = await supabase.auth.signInWithOtp({
          email: trimmedEmail,
          options: { shouldCreateUser: false },
        });
        if (otpFallbackErr) {
          setError(
            "Bu e-posta adresi zaten kayıtlı ve doğrulama e-postası gönderilemedi: " +
              translateAuthError(otpFallbackErr.message)
          );
          return;
        }
        setVerifiedE164(e164);
        setEmailOtp("");
        setStep("verify-email");
        setCooldownSec(60);
        setSuccess(
          `${trimmedEmail} adresi zaten kayıtlı olduğu için hesabına yeni bir doğrulama kodu gönderildi.`
        );
        return;
      }

      setVerifiedE164(e164);

      // If Supabase returned an active session immediately (email confirm disabled)
      if (data.session) {
        if (!smsRequired) {
          const saved = await saveMandatoryPhoneDirect(dialCode, phoneInput);
          if (saved) {
            router.push("/");
            router.refresh();
          }
          return;
        }
        setStep("verify-phone");
        await triggerPhoneVerificationSms(dialCode, phoneInput);
        return;
      }

      // Standard flow: require Email OTP verification (6-8 digits) first
      setEmailOtp("");
      setStep("verify-email");
      setCooldownSec(60);
      setSuccess(
        `${trimmedEmail} adresine doğrulama kodu gönderildi. Lütfen gelen kutunu (ve gereksiz kutusunu) kontrol et.`
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyEmailOtp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanCode = emailOtp.replace(/\D/g, "");
    if (cleanCode.length < 6 || cleanCode.length > 8) {
      setError("Lütfen e-postana gönderilen doğrulama kodunu eksiksiz gir.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Vektor Bulut kimlik servisi şu an yapılandırılmamış.");
      return;
    }

    setLoading(true);
    try {
      const trimmedEmail = email.trim();
      let verifyResult = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token: cleanCode,
        type: "signup",
      });

      if (verifyResult.error) {
        verifyResult = await supabase.auth.verifyOtp({
          email: trimmedEmail,
          token: cleanCode,
          type: "email",
        });
      }

      if (verifyResult.error) {
        setError(translateAuthError(verifyResult.error.message));
        return;
      }

      // Email verified!
      if (!smsRequired) {
        if (phoneInput.trim()) {
          const saved = await saveMandatoryPhoneDirect(dialCode, phoneInput);
          if (saved) {
            router.push("/");
            router.refresh();
            return;
          }
        }
        setStep("verify-phone");
        setSuccess(
          "E-posta doğrulandı. Son adım olarak cep telefonu numaranı kaydet."
        );
        return;
      }

      // Full SMS verification mode
      setStep("verify-phone");
      setSmsOtp("");
      if (phoneInput.trim()) {
        await triggerPhoneVerificationSms(dialCode, phoneInput);
      } else {
        setSuccess(
          "E-posta doğrulandı. Şimdi son adım olarak cep telefonunu SMS koduyla doğrula."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleResendEmailOtp() {
    if (cooldownSec > 0 || loading) return;
    setError(null);
    setSuccess(null);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setLoading(true);
    try {
      const targetEmail = email.trim();
      const { error: resendErr } = await supabase.auth.resend({
        type: "signup",
        email: targetEmail,
      });
      if (resendErr) {
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email: targetEmail,
          options: { shouldCreateUser: false },
        });
        if (otpErr) {
          setError(translateAuthError(otpErr.message));
          return;
        }
      }
      setCooldownSec(60);
      setSuccess("Yeni e-posta doğrulama kodu gönderildi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyPhoneSms(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanCode = smsOtp.replace(/\D/g, "");
    if (cleanCode.length < 6 || cleanCode.length > 8) {
      setError("Lütfen telefonuna gönderilen SMS doğrulama kodunu eksiksiz gir.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Vektor Bulut kimlik servisi şu an yapılandırılmamış.");
      return;
    }

    setLoading(true);
    try {
      if (smsVerifyMode === "custom_gateway") {
        const res = await fetch("/api/auth/sms/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: cleanCode }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setError(data.error ?? "SMS doğrulama kodu doğrulanamadı.");
          return;
        }
        router.push("/");
        router.refresh();
        return;
      }

      // Supabase Native Phone OTP verification
      const targetPhone =
        verifiedE164 || normalizeE164Phone(dialCode, phoneInput).e164 || "";
      if (!targetPhone) {
        setError("Lütfen önce geçerli telefon numarana SMS kodu gönder.");
        return;
      }

      const { error: verifyErr } = await supabase.auth.verifyOtp({
        phone: targetPhone,
        token: cleanCode,
        type: "phone_change",
      });

      if (verifyErr) {
        setError(translateAuthError(verifyErr.message));
        return;
      }

      await supabase.auth
        .updateUser({
          data: {
            phone_verified: true,
            verified_phone: targetPhone,
            phone_verified_at: new Date().toISOString(),
          },
        })
        .catch(() => null);

      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOutReset() {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => null);
    }
    setStep("credentials");
    setSmsSent(false);
    setSmsOtp("");
    setEmailOtp("");
    setError(null);
    setSuccess(null);
    router.refresh();
  }

  const showStepper =
    mode === "register" ||
    step === "verify-email" ||
    (smsRequired && step === "verify-phone");
  const activeStageNum =
    step === "credentials" ? 1 : step === "verify-email" ? 2 : 3;
  const stepperItems = smsRequired
    ? [
        { n: 1, label: "1. Bilgiler" },
        { n: 2, label: "2. E-posta Kodu" },
        { n: 3, label: "3. SMS Onayı" },
      ]
    : [
        { n: 1, label: "1. Bilgiler & Telefon" },
        { n: 2, label: "2. E-posta Doğrulama" },
      ];

  return (
    <div className="w-full max-w-md">
      <div className="mb-6 flex items-center justify-between">
        {requireAuth ? (
          <span className="text-xs font-medium text-slate-400">
            Üye girişi gerekli
          </span>
        ) : step === "verify-phone" ? (
          <button
            type="button"
            onClick={() => void handleSignOutReset()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 transition-colors hover:bg-[#131c2e] hover:text-slate-100"
          >
            <SignOut size={15} aria-hidden="true" />
            <span>Çıkış yap / Misafir modu</span>
          </button>
        ) : (
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-slate-400 transition-colors hover:bg-[#131c2e] hover:text-slate-100"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Sohbete dön</span>
          </Link>
        )}
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22304b] bg-[#0f1728] px-2.5 py-1 font-mono text-[11px] text-slate-400">
          <ShieldCheck size={13} className="text-emerald-400" aria-hidden="true" />
          <span>Vektor Bulut Kimlik</span>
        </span>
      </div>

      <div className="rounded-2xl border border-[#1e2b45] bg-[#0d1424]/95 p-6 shadow-2xl shadow-black/50 backdrop-blur-sm sm:p-7">
        <div className="mb-5 flex items-center gap-3">
          <VektorLogo size={38} />
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-50">
              Vektor AI
            </h1>
            <p className="text-xs text-slate-400">
              {step === "verify-email"
                ? "E-posta doğrulama kodunu onayla"
                : step === "verify-phone"
                  ? smsRequired
                    ? "Zorunlu cep telefonu SMS doğrulaması"
                    : "Zorunlu cep telefonu numarası kaydı"
                  : "Güvenli hesap girişi ve doğrulamalı kayıt"}
            </p>
          </div>
        </div>

        {/* Verification Progress Bar */}
        {showStepper && (
          <div
            aria-label="Kayıt doğrulama adımları"
            className={cn(
              "mb-5 grid gap-1.5 rounded-xl border border-[#1a2640] bg-[#090d16] p-2",
              smsRequired ? "grid-cols-3" : "grid-cols-2"
            )}
          >
            {stepperItems.map((s) => {
              const done = activeStageNum > s.n;
              const current = activeStageNum === s.n;
              return (
                <div
                  key={s.n}
                  className={cn(
                    "flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 font-mono text-[10px] font-medium transition-colors",
                    current
                      ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : done
                        ? "bg-[#111c33] text-sky-300"
                        : "text-slate-500"
                  )}
                >
                  {done && (
                    <CheckCircle size={11} weight="fill" aria-hidden="true" />
                  )}
                  <span>{s.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* ==================== STEP 1: CREDENTIALS ==================== */}
        {step === "credentials" && (
          <>
            <div
              className="mb-5 grid grid-cols-2 rounded-xl border border-[#1e2b45] bg-[#090d16] p-1"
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

            {/* Google OAuth Button (both Login and Register) */}
            <button
              type="button"
              disabled={oauthLoading || loading}
              onClick={() => void handleGoogleOAuth()}
              className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-[#2a3b5f] bg-[#121b30] px-4 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:border-sky-400/55 hover:bg-[#17233d] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {oauthLoading ? (
                <SpinnerGap
                  size={18}
                  className="animate-spin text-sky-400"
                  aria-hidden="true"
                />
              ) : (
                <GoogleMarkSvg />
              )}
              <span>
                {mode === "login"
                  ? "Google ile Giriş Yap"
                  : "Google ile Kayıt Ol"}
              </span>
            </button>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#1b2741]" />
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                veya
              </span>
              <div className="h-px flex-1 bg-[#1b2741]" />
            </div>

            {/* Login Method Sub-Toggle (only when SMS provider is active) */}
            {mode === "login" && smsRequired && (
              <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#1a2640] bg-[#090d16] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod("email");
                    setError(null);
                    setSuccess(null);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors",
                    loginMethod === "email"
                      ? "bg-[#152038] text-sky-300"
                      : "text-slate-400 hover:text-slate-200"
                  )}
                >
                  <EnvelopeSimple size={14} aria-hidden="true" />
                  <span>E-posta ile</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod("phone");
                    setLoginPhoneSmsSent(false);
                    setLoginPhoneCode("");
                    setError(null);
                    setSuccess(null);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors",
                    loginMethod === "phone"
                      ? "bg-[#152038] text-emerald-300"
                      : "text-slate-400 hover:text-slate-200"
                  )}
                >
                  <DeviceMobile size={14} aria-hidden="true" />
                  <span>Telefon (SMS) ile</span>
                </button>
              </div>
            )}

            <form
              onSubmit={handleCredentialsSubmit}
              className="space-y-4"
              noValidate
            >
              {/* Phone-only SMS Login */}
              {mode === "login" && loginMethod === "phone" ? (
                <>
                  <div>
                    <label
                      htmlFor="vektor-login-phone"
                      className="mb-1.5 block text-xs font-medium text-slate-300"
                    >
                      Kayıtlı cep telefonu numaran
                    </label>
                    <div className="flex gap-2">
                      <select
                        aria-label="Ülke telefon kodu"
                        value={dialCode}
                        disabled={loginPhoneSmsSent}
                        onChange={(e) => setDialCode(e.target.value)}
                        className="w-[112px] shrink-0 rounded-xl border border-[#243352] bg-[#090d16] px-2.5 py-2.5 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none disabled:opacity-60"
                      >
                        {COUNTRY_DIAL_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.country}
                          </option>
                        ))}
                      </select>
                      <div className="relative flex-1">
                        <DeviceMobile
                          size={17}
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
                        />
                        <input
                          id="vektor-login-phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          disabled={loginPhoneSmsSent}
                          required
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value)}
                          placeholder={activeDialOption.placeholder}
                          className="w-full rounded-xl border border-[#243352] bg-[#090d16] py-2.5 pr-3 pl-9 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
                        />
                      </div>
                    </div>
                  </div>

                  {loginPhoneSmsSent && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="vektor-login-sms-code"
                          className="text-xs font-medium text-slate-300"
                        >
                          SMS Giriş Kodu
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setLoginPhoneSmsSent(false);
                            setLoginPhoneCode("");
                          }}
                          className="cursor-pointer text-[11px] text-sky-400 hover:text-sky-300"
                        >
                          Numarayı değiştir
                        </button>
                      </div>
                      <input
                        id="vektor-login-sms-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={8}
                        required
                        value={loginPhoneCode}
                        onChange={(e) =>
                          setLoginPhoneCode(
                            e.target.value.replace(/\D/g, "").slice(0, 8)
                          )
                        }
                        placeholder="000000"
                        className="w-full rounded-xl border border-emerald-500/40 bg-[#090d16] py-3 text-center font-mono text-lg tracking-[0.32em] text-emerald-200 placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Email Field */}
                  <div>
                    <label
                      htmlFor="vektor-email"
                      className="mb-1.5 block text-xs font-medium text-slate-300"
                    >
                      E-posta adresi <span className="text-rose-400">*</span>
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

                  {/* Mandatory Phone Number Field on Register */}
                  {mode === "register" && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="vektor-register-phone"
                          className="text-xs font-medium text-slate-300"
                        >
                          Cep telefonu numarası{" "}
                          <span className="text-rose-400">*</span>
                        </label>
                        <span className="font-mono text-[10px] text-emerald-300">
                          {smsRequired ? "SMS Doğrulamalı · Zorunlu" : "Zorunlu"}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <select
                          aria-label="Ülke telefon kodu"
                          value={dialCode}
                          onChange={(e) => setDialCode(e.target.value)}
                          className="w-[112px] shrink-0 rounded-xl border border-[#243352] bg-[#090d16] px-2.5 py-2.5 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                        >
                          {COUNTRY_DIAL_OPTIONS.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.country}
                            </option>
                          ))}
                        </select>
                        <div className="relative flex-1">
                          <DeviceMobile
                            size={17}
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
                          />
                          <input
                            id="vektor-register-phone"
                            name="phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel-national"
                            required
                            value={phoneInput}
                            onChange={(e) => setPhoneInput(e.target.value)}
                            placeholder={activeDialOption.placeholder}
                            className="w-full rounded-xl border border-[#243352] bg-[#090d16] py-2.5 pr-3 pl-9 font-mono text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-sky-400 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Password Field */}
                  <div>
                    <label
                      htmlFor="vektor-password"
                      className="mb-1.5 block text-xs font-medium text-slate-300"
                    >
                      Şifre <span className="text-rose-400">*</span>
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
                        aria-label={
                          showPassword ? "Şifreyi gizle" : "Şifreyi göster"
                        }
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
                </>
              )}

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
                disabled={loading || oauthLoading}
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
                  loginMethod === "phone" ? (
                    <span>
                      {loginPhoneSmsSent
                        ? "SMS Kodu ile Giriş Yap"
                        : "SMS Giriş Kodu Gönder"}
                    </span>
                  ) : (
                    <span>Giriş Yap</span>
                  )
                ) : (
                  <span>Kayıt Ol ve Doğrulama Kodu Gönder</span>
                )}
              </button>
            </form>
          </>
        )}

        {/* ==================== STEP 2: EMAIL OTP (6-8 DIGITS) ==================== */}
        {step === "verify-email" && (
          <form onSubmit={handleVerifyEmailOtp} className="space-y-4">
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs leading-relaxed text-sky-100">
              <p className="font-semibold text-white">
                E-posta Doğrulama Kodu Gönderildi
              </p>
              <p className="mt-1 text-sky-200/90">
                <strong>{email}</strong> adresine gönderdiğimiz e-postadaki{" "}
                <strong>doğrulama kodunu</strong> aşağıya gir.
                {smsRequired
                  ? " Ardından cep telefonuna SMS onay kodu gönderilecek."
                  : " Kod onaylandığında hesabın hemen açılacak."}
              </p>
            </div>

            <div>
              <label
                htmlFor="vektor-email-otp"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300"
              >
                <Key size={14} className="text-sky-400" aria-hidden="true" />
                <span>E-posta Doğrulama Kodu</span>
              </label>
              <input
                id="vektor-email-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                required
                value={emailOtp}
                onChange={(e) =>
                  setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 8))
                }
                placeholder="12345678"
                className="w-full rounded-xl border border-sky-500/45 bg-[#090d16] py-3 text-center font-mono text-xl tracking-[0.28em] text-sky-100 placeholder:text-slate-600 focus:border-sky-400 focus:outline-none"
              />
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
              disabled={loading || emailOtp.length < 6}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <SpinnerGap
                    size={17}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                  <span>Doğrulanıyor...</span>
                </>
              ) : (
                <span>
                  {smsRequired
                    ? "E-postayı Doğrula ve SMS Adımına Geç"
                    : "E-postayı Doğrula ve Hesabı Aç"}
                </span>
              )}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setStep("credentials");
                  setError(null);
                  setSuccess(null);
                }}
                className="cursor-pointer text-slate-400 hover:text-slate-200"
              >
                ← Bilgileri düzenle
              </button>

              <button
                type="button"
                disabled={cooldownSec > 0 || loading}
                onClick={() => void handleResendEmailOtp()}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-sky-400 hover:text-sky-300 disabled:cursor-not-allowed disabled:text-slate-500"
              >
                <ArrowClockwise size={13} aria-hidden="true" />
                <span>
                  {cooldownSec > 0
                    ? `Tekrar gönder (${cooldownSec}s)`
                    : "Kodu tekrar gönder"}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* ==================== STEP 3: MANDATORY PHONE (SAVE OR SMS OTP) ==================== */}
        {step === "verify-phone" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-100">
              <p className="font-semibold text-white">
                {smsRequired
                  ? "Cep Telefonu SMS Doğrulaması (Zorunlu)"
                  : "Cep Telefonu Numaranı Kaydet (Zorunlu)"}
              </p>
              <p className="mt-1 text-emerald-200/90">
                {smsRequired
                  ? "Hesap güvenliği için tüm üyeliklerde cep telefonu numarası SMS doğrulama kodu ile onaylanır."
                  : "Hesabını tamamlamak için geçerli cep telefonu numaranı kaydetmen zorunludur."}
              </p>
            </div>

            <div>
              <label
                htmlFor="vektor-verify-phone"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Cep telefonu numaran <span className="text-rose-400">*</span>
              </label>
              <div className="flex gap-2">
                <select
                  aria-label="Ülke telefon kodu"
                  value={dialCode}
                  onChange={(e) => setDialCode(e.target.value)}
                  className="w-[112px] shrink-0 rounded-xl border border-[#243352] bg-[#090d16] px-2.5 py-2.5 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                >
                  {COUNTRY_DIAL_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.country}
                    </option>
                  ))}
                </select>
                <div className="relative flex-1">
                  <DeviceMobile
                    size={17}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
                  />
                  <input
                    id="vektor-verify-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder={activeDialOption.placeholder}
                    className="w-full rounded-xl border border-[#243352] bg-[#090d16] py-2.5 pr-3 pl-9 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              {smsRequired ? (
                <button
                  type="button"
                  disabled={loading || cooldownSec > 0}
                  onClick={async () => {
                    setError(null);
                    setSuccess(null);
                    setLoading(true);
                    try {
                      await triggerPhoneVerificationSms();
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className={cn(
                    "mt-2.5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    smsSent
                      ? "border-[#26385b] bg-[#11192c] text-sky-300 hover:border-sky-400/50"
                      : "border-emerald-500/50 bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                  )}
                >
                  {loading && !smsSent ? (
                    <>
                      <SpinnerGap
                        size={15}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                      <span>SMS Gönderiliyor...</span>
                    </>
                  ) : cooldownSec > 0 ? (
                    <span>Yeni SMS Kodu Gönder ({cooldownSec}s)</span>
                  ) : (
                    <span>
                      {smsSent
                        ? "SMS Kodunu Tekrar Gönder"
                        : "SMS Doğrulama Kodu Gönder"}
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setError(null);
                    setSuccess(null);
                    setLoading(true);
                    try {
                      const saved = await saveMandatoryPhoneDirect();
                      if (saved) {
                        router.push("/");
                        router.refresh();
                      }
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <SpinnerGap
                        size={16}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                      <span>Kaydediliyor...</span>
                    </>
                  ) : (
                    <span>Telefon Numarasını Kaydet ve Devam Et</span>
                  )}
                </button>
              )}
            </div>

            {smsRequired && smsSent && (
              <form onSubmit={handleVerifyPhoneSms} className="space-y-3 pt-1">
                <div>
                  <label
                    htmlFor="vektor-sms-otp"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300"
                  >
                    <Key
                      size={14}
                      className="text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>SMS Doğrulama Kodu</span>
                  </label>
                  <input
                    id="vektor-sms-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    required
                    value={smsOtp}
                    onChange={(e) =>
                      setSmsOtp(e.target.value.replace(/\D/g, "").slice(0, 8))
                    }
                    placeholder="000000"
                    className="w-full rounded-xl border border-emerald-500/45 bg-[#090d16] py-3 text-center font-mono text-xl tracking-[0.28em] text-emerald-100 placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || smsOtp.length < 6}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <SpinnerGap
                        size={17}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                      <span>Onaylanıyor...</span>
                    </>
                  ) : (
                    <span>SMS Kodunu Onayla ve Hesabı Aç</span>
                  )}
                </button>
              </form>
            )}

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
          </div>
        )}

        <div className="mt-5 space-y-2 border-t border-[#1c2841] pt-4 text-center">
          {!requireAuth && step === "credentials" && (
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
            {smsRequired
              ? "Hesabın Vektor Bulut güvenliği, e-posta doğrulama kodu ve SMS onayı ile korunur."
              : "Hesabın Vektor Bulut güvenliği ve e-posta doğrulama kodu ile korunur."}
          </p>
        </div>
      </div>
    </div>
  );
}
