"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Eye,
  EyeSlash,
  Key,
  LockSimple,
  ShieldCheck,
  SpinnerGap,
  WarningCircle,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";

interface AdminPinGateProps {
  actorEmail: string;
}

export function AdminPinGate({ actorEmail }: AdminPinGateProps) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pin.trim() || submitting || locked) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        locked?: boolean;
      };

      if (!res.ok) {
        if (data.locked || res.status === 429) {
          setLocked(true);
        }
        setError(data.error ?? "PIN doğrulanamadı.");
        setPin("");
        return;
      }

      // Reload server component with signed HttpOnly cookie active
      router.refresh();
    } catch {
      setError("Sunucuya bağlanılamadı. Lütfen tekrar dene.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#090d16] p-4 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-[#202f4d] bg-[#0e1526] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <VektorLogo size={30} />
            <div>
              <h1 className="text-base font-semibold text-white">
                2. Katman Yönetici Kilidi
              </h1>
              <p className="text-[11px] text-slate-400">{actorEmail}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            <ShieldCheck size={12} weight="fill" aria-hidden="true" />
            PIN
          </span>
        </div>

        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 text-xs text-violet-100">
          <LockSimple
            size={16}
            className="mt-0.5 shrink-0 text-violet-300"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            Yönetim panelini açmak için sunucu yapılandırmasında belirlediğin{" "}
            <strong>Yönetici PIN / Parola</strong> kodunu gir. 5 hatalı denemede
            erişim 15 dakika kilitlenir.
          </p>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-xs text-red-200">
            <WarningCircle
              size={16}
              className="mt-0.5 shrink-0 text-red-400"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-pin-input"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Yönetici PIN Kodu
            </label>
            <div className="relative">
              <Key
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                id="admin-pin-input"
                type={showPin ? "text" : "password"}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                disabled={submitting || locked}
                autoFocus
                autoComplete="off"
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-[#243454] bg-[#090d16] py-2.5 pr-10 pl-9 font-mono text-sm tracking-wider text-white placeholder:text-slate-600 focus:border-emerald-400/70 focus:outline-none disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowPin((s) => !s)}
                aria-label={showPin ? "PIN gizle" : "PIN göster"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-md p-1 text-slate-400 hover:text-slate-200"
              >
                {showPin ? (
                  <EyeSlash size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={!pin.trim() || submitting || locked}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <SpinnerGap size={15} className="animate-spin" aria-hidden="true" />
                <span>Doğrulanıyor...</span>
              </>
            ) : (
              <>
                <LockSimple size={15} weight="bold" aria-hidden="true" />
                <span>Kilidi Aç ve Panele Gir</span>
              </>
            )}
          </button>
        </form>

        <div className="mt-4 border-t border-[#19243b] pt-3.5 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-slate-200"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Çalışma Alanına Dön</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
