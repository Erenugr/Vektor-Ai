"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowClockwise,
  ArrowLeft,
  ChatCircleText,
  CheckCircle,
  CloudCheck,
  Code,
  Database,
  Gauge,
  ImageSquare,
  Lightning,
  RocketLaunch,
  ShieldCheck,
  SignIn,
  VideoCamera,
  WarningCircle,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import type { QuotaSnapshot } from "@/lib/rate-limit/upstash";
import { cn } from "@/lib/utils";

interface HealthPayload {
  ok: boolean;
  phase: number;
  features: Record<string, boolean>;
  providers: {
    google: boolean;
    groq: boolean;
    openrouter: boolean;
  };
  cloudflare: {
    configured: boolean;
  };
  upstash: {
    configured: boolean;
    connected: boolean;
    latencyMs: number | null;
  };
  supabase: {
    configured: boolean;
    authenticated: boolean;
    schemaReady: boolean;
  };
}

function formatResetCountdown(resetMs: number): string {
  const diffSec = Math.max(0, Math.ceil((resetMs - Date.now()) / 1000));
  if (diffSec < 60) return `${diffSec} sn içinde`;
  const mins = Math.ceil(diffSec / 60);
  return `${mins} dk içinde`;
}

export function StatusDashboard() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [quota, setQuota] = useState<QuotaSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchStatus = useCallback(async () => {
    const [hRes, qRes] = await Promise.all([
      fetch("/api/health", { cache: "no-store" }),
      fetch("/api/quota", { cache: "no-store" }),
    ]);
    const nextHealth = hRes.ok ? ((await hRes.json()) as HealthPayload) : null;
    const nextQuota = qRes.ok ? ((await qRes.json()) as QuotaSnapshot) : null;
    return { nextHealth, nextQuota };
  }, []);

  const handleManualRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const { nextHealth, nextQuota } = await fetchStatus();
      if (nextHealth) setHealth(nextHealth);
      if (nextQuota) setQuota(nextQuota);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchStatus]);

  useEffect(() => {
    let cancelled = false;
    fetchStatus()
      .then(({ nextHealth, nextQuota }) => {
        if (cancelled) return;
        if (nextHealth) setHealth(nextHealth);
        if (nextQuota) setQuota(nextQuota);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchStatus]);

  const isUnlimited = Boolean(quota?.unlimited);
  const chatPct = isUnlimited
    ? 100
    : quota
      ? Math.round((quota.chat.remaining / Math.max(1, quota.chat.limit)) * 100)
      : 100;
  const imagePct = isUnlimited
    ? 100
    : quota
      ? Math.round((quota.image.remaining / Math.max(1, quota.image.limit)) * 100)
      : 100;

  const services = health
    ? [
        {
          name: "Vektor Core Motoru",
          role: "Vektor Flash & Vektor Pro — çok modlu sohbet, görsel/PDF analizi ve Vektor Voice",
          ok: health.providers.google,
          detail: health.providers.google ? "Aktif" : "Eksik",
        },
        {
          name: "Vektor Turbo Motoru",
          role: "Vektor Pulse, Vektor Prime & Vektor Air — ultra düşük gecikmeli yanıtlar",
          ok: health.providers.groq,
          detail: health.providers.groq ? "Aktif" : "Eksik",
        },
        {
          name: "Vektor Apex Motoru",
          role: "Vektor Omega, Vektor Codex, Vektor Ultra & Vektor Spark — 1M bağlamlı ileri kodlama ve derin mantık",
          ok: health.providers.openrouter,
          detail: health.providers.openrouter ? "Aktif" : "Eksik",
        },
        {
          name: "Vektor Vision Motoru",
          role: "Vision Flash, Vision Pro, Vision Studio & Vision Art görsel üretimi",
          ok: health.cloudflare.configured,
          detail: health.cloudflare.configured ? "Aktif" : "Eksik",
        },
        {
          name: "Vektor Telemetri & Önbellek",
          role: "Anlık sistem gecikme ölçümü ve günlük kullanım sayaçları",
          ok: health.upstash.connected,
          detail: health.upstash.connected
            ? `Bağlı · ${health.upstash.latencyMs ?? 0} ms`
            : health.upstash.configured
              ? "Bağlantı Hatası"
              : "Eksik",
        },
        {
          name: "Vektor Bulut Depolama",
          role: "Üye hesapları ve satır düzeyi korumalı bulut sohbet geçmişi",
          ok: health.supabase.configured && health.supabase.schemaReady,
          warn: health.supabase.configured && !health.supabase.schemaReady,
          detail: !health.supabase.configured
            ? "Eksik"
            : health.supabase.schemaReady
              ? "Bulut Aktif"
              : "Kimlik Aktif · Şema Bekliyor",
        },
      ]
    : [];

  return (
    <div className="flex min-h-dvh flex-col bg-[#090d16] text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#18233a] bg-[#0a0f1c]/95 px-4 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Sohbete Dön</span>
          </Link>

          <div className="hidden h-5 w-px bg-[#1f2c48] sm:block" />

          <div className="flex items-center gap-2">
            <VektorLogo size={26} />
            <span className="text-sm font-semibold tracking-tight text-slate-50">
              Sistem &amp; Kota Durumu
            </span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
              CANLI
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/studio"
            className="hidden items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-emerald-500/45 hover:text-emerald-200 sm:inline-flex"
          >
            <ImageSquare size={14} aria-hidden="true" />
            <span>Vektor Vision</span>
          </Link>

          <Link
            href="/youtube"
            className="hidden items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-3 py-1.5 text-xs font-medium text-rose-300 transition-colors hover:border-rose-500/45 hover:text-rose-200 sm:inline-flex"
          >
            <VideoCamera size={14} aria-hidden="true" />
            <span>Vektor Video</span>
          </Link>

          <Link
            href="/plus?from=codex"
            className="hidden items-center gap-1.5 rounded-xl border border-violet-500/35 bg-[#141933] px-3 py-1.5 text-xs font-medium text-violet-200 transition-colors hover:border-violet-400/60 hover:text-white sm:inline-flex"
          >
            <Code size={14} aria-hidden="true" />
            <span>Vektor Codex</span>
            <span className="rounded bg-violet-500/25 px-1 py-0.5 font-mono text-[9px] text-violet-200">
              PLUS
            </span>
          </Link>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleManualRefresh()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white disabled:opacity-60"
          >
            <ArrowClockwise
              size={14}
              className={cn(refreshing && "animate-spin")}
              aria-hidden="true"
            />
            <span>Yenile</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 p-4 sm:p-6">
        {/* Top Banner */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-400">
              <ShieldCheck size={24} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-50">
                Vektor AI Sistem Durumu &amp; Canlı Telemetri
              </h1>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                Tüm Vektor dil, görsel, ses ve video motorlarının canlı sağlık
                durumu ve üretim telemetrisi.
              </p>
            </div>
          </div>

          {quota && (
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 font-mono text-xs text-emerald-300">
                {quota.unlimited
                  ? "Sınırsız Üretim Aktif"
                  : quota.tier === "user"
                    ? "Üye Kotası (2x)"
                    : "Misafir Kotası"}
              </span>
              {!quota.unlimited && quota.tier === "guest" && (
                <Link
                  href="/auth"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                >
                  <SignIn size={14} aria-hidden="true" />
                  <span>Giriş Yap (2x Kota)</span>
                </Link>
              )}
            </div>
          )}
        </section>

        {/* Live Quota & Usage Cards */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Chat Quota */}
          <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <ChatCircleText
                  size={16}
                  className="text-sky-400"
                  aria-hidden="true"
                />
                <span>Sohbet Kotası</span>
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {quota?.chat.windowLabel ?? "10 dk"}
              </span>
            </div>

            <div className="mt-4 flex items-baseline justify-between">
              <p className="font-mono text-2xl font-bold text-slate-50">
                {loading
                  ? "—"
                  : isUnlimited
                    ? "Sınırsız"
                    : `${quota?.chat.remaining ?? 0} / ${quota?.chat.limit ?? 0}`}
              </p>
              <span className="text-xs text-slate-400">
                {isUnlimited ? "limit yok" : "kalan istek"}
              </span>
            </div>

            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#162138]">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  chatPct > 35
                    ? "bg-sky-400"
                    : chatPct > 15
                      ? "bg-amber-400"
                      : "bg-red-400"
                )}
                style={{ width: `${chatPct}%` }}
              />
            </div>

            <p className="mt-2.5 text-[11px] text-slate-400">
              {isUnlimited
                ? "Üretim sınırı kapalı — dilediğin kadar sohbet edebilirsin."
                : quota
                  ? `Pencere yenileme: ${formatResetCountdown(quota.chat.reset)}`
                  : "Yükleniyor..."}
            </p>
          </div>

          {/* Image Studio Quota */}
          <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <ImageSquare
                  size={16}
                  className="text-emerald-400"
                  aria-hidden="true"
                />
                <span>Görsel &amp; Video Kotası</span>
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {quota?.image.windowLabel ?? "Sınırsız"}
              </span>
            </div>

            <div className="mt-4 flex items-baseline justify-between">
              <p className="font-mono text-2xl font-bold text-slate-50">
                {loading
                  ? "—"
                  : isUnlimited
                    ? "Sınırsız"
                    : `${quota?.image.remaining ?? 0} / ${quota?.image.limit ?? 0}`}
              </p>
              <span className="text-xs text-slate-400">
                {isUnlimited ? "limit yok" : "kalan görsel"}
              </span>
            </div>

            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#162138]">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  imagePct > 35
                    ? "bg-emerald-400"
                    : imagePct > 15
                      ? "bg-amber-400"
                      : "bg-red-400"
                )}
                style={{ width: `${imagePct}%` }}
              />
            </div>

            <p className="mt-2.5 text-[11px] text-slate-400">
              {isUnlimited
                ? "Görsel, sahne ve seslendirme üretiminde kota sınırı kapalı."
                : quota
                  ? `Pencere yenileme: ${formatResetCountdown(quota.image.reset)}`
                  : "Yükleniyor..."}
            </p>
          </div>

          {/* Today's Redis Usage Counters */}
          <div className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Gauge size={16} className="text-violet-400" aria-hidden="true" />
                <span>Bugünkü Kullanım</span>
              </span>
              <span className="font-mono text-[11px] text-emerald-300">
                {quota?.redis.connected
                  ? `Telemetri ${quota.redis.latencyMs ?? 0} ms`
                  : "Telemetri Bekleniyor"}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-[#1c2842] bg-[#0a101f] p-2.5">
                <p className="text-[11px] text-slate-400">Sohbet İsteğin</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-100">
                  {loading ? "—" : (quota?.todayStats.userChatCount ?? 0)}
                </p>
              </div>
              <div className="rounded-xl border border-[#1c2842] bg-[#0a101f] p-2.5">
                <p className="text-[11px] text-slate-400">Ürettiğin Görsel</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-100">
                  {loading ? "—" : (quota?.todayStats.userImageCount ?? 0)}
                </p>
              </div>
            </div>

            <p className="mt-2.5 font-mono text-[11px] text-slate-500">
              Tarih (UTC): {quota?.todayStats.date ?? "—"}
            </p>
          </div>
        </section>

        {/* Service Health Matrix */}
        <section className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Lightning
                size={16}
                className="text-emerald-400"
                aria-hidden="true"
              />
              <span>Bağlı Servisler &amp; Altyapı Sağlığı</span>
            </h2>
            <span className="font-mono text-[11px] text-slate-400">
              6 Vektor Servisi
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {services.map((svc) => (
              <div
                key={svc.name}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#1d2b46] bg-[#0a101f] p-3.5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-100">
                    {svc.name}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                    {svc.role}
                  </p>
                </div>

                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium",
                    svc.ok
                      ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                      : svc.warn
                        ? "border-amber-500/35 bg-amber-500/12 text-amber-200"
                        : "border-red-500/35 bg-red-500/12 text-red-300"
                  )}
                >
                  {svc.ok ? (
                    <CheckCircle size={12} weight="fill" aria-hidden="true" />
                  ) : (
                    <WarningCircle size={12} weight="fill" aria-hidden="true" />
                  )}
                  {svc.detail}
                </span>
              </div>
            ))}
          </div>

          {health?.supabase.configured && !health.supabase.schemaReady && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-200">
              <Database
                size={16}
                className="mt-0.5 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <span>
                <strong>Vektor Bulut Kaydı Bekleniyor:</strong> Bulut veritabanı
                şeması hazır olduğunda sohbet senkronizasyonu otomatik aktif
                olur.
              </span>
            </div>
          )}
        </section>

        {/* Security & Infrastructure Summary */}
        <section className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5">
          <div className="mb-3 flex items-center gap-2">
            <RocketLaunch
              size={16}
              className="text-sky-400"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-slate-100">
              Güvenlik &amp; Altyapı Koruması
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-[#1c2842] bg-[#0a101f] p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                <CloudCheck size={15} aria-hidden="true" />
                <span>Avrupa (Frankfurt) Bölgesi</span>
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Türkiye&apos;den en düşük gecikme için EU sunucularında optimize
                edildi.
              </p>
            </div>

            <div className="rounded-xl border border-[#1c2842] bg-[#0a101f] p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>HTTP Güvenlik Başlıkları</span>
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                X-Frame-Options, nosniff, Referrer-Policy ve Permissions-Policy
                aktif.
              </p>
            </div>

            <div className="rounded-xl border border-[#1c2842] bg-[#0a101f] p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                <CheckCircle size={15} aria-hidden="true" />
                <span>İzole Veri &amp; Canlı İzleme</span>
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Sohbet verileri satır düzeyi yetkiyle izole edilir, tüm Vektor
                uç noktaları anlık izlenir.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
