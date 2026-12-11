"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Buildings,
  Check,
  CheckCircle,
  Clock,
  Code,
  Cpu,
  Crown,
  ImageSquare,
  Lightning,
  LockSimple,
  ShieldCheck,
  Sparkle,
  TerminalWindow,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import { cn } from "@/lib/utils";

interface VektorPlusViewProps {
  fromCodex: boolean;
  initialEmail: string | null;
  activePlan?: "free" | "plus" | "team";
  planExpiresAt?: string | null;
}

type BillingCycle = "monthly" | "yearly";
type CheckoutPlanId = "plus" | "team";

interface PlanMeta {
  id: CheckoutPlanId;
  name: string;
  monthlyPrice: number;
  yearlyMonthlyPrice: number;
  subtitle: string;
}

const CHECKOUT_PLANS: Record<CheckoutPlanId, PlanMeta> = {
  plus: {
    id: "plus",
    name: "Vektor Plus",
    monthlyPrice: 399,
    yearlyMonthlyPrice: 319,
    subtitle: "Vektor Codex Stüdyosu + Vektor Omega Erken Erişim",
  },
  team: {
    id: "team",
    name: "Vektor Takım",
    monthlyPrice: 1190,
    yearlyMonthlyPrice: 950,
    subtitle: "5+ ekip üyesi, kurumsal fatura ve öncelikli hat",
  },
};

const CODEX_CAPABILITIES = [
  {
    icon: TerminalWindow,
    title: "Ayrı Vektor Codex Stüdyosu",
    desc: "Sohbet akışından bağımsız, tam ekran kod mimarisi, dosya ağacı analizi ve üretim kalitesinde geliştirme ortamı.",
  },
  {
    icon: Cpu,
    title: "Derin Hata Ayıklama & Refactoring",
    desc: "TypeScript, Next.js, Python, SQL ve mikroservis mimarilerinde çok dosyalı kök neden analizi ve güvenli yeniden yapılandırma.",
  },
  {
    icon: ShieldCheck,
    title: "Güvenlik & Performans Denetimi",
    desc: "API uç noktaları, yetkilendirme kuralları, veritabanı indeksleri ve sorgu darboğazları için otomatik denetim.",
  },
  {
    icon: Clock,
    title: "Vektor Omega (1M) Erken Erişim",
    desc: "1 Milyon bağlamlı yeni nesil amiral gemisi Vektor Omega açıldığında öncelikli erişim hakkı.",
  },
];

const FAQ_ITEMS = [
  {
    q: "Vektor Codex neden Vektor Plus içinde yer alıyor?",
    a: "Vektor Codex, standart sohbet yerine yoğun işlem gücü gerektiren özel bir mühendislik ve kod mimarisi stüdyosudur. Vektor Plus ile kesintisiz ve öncelikli işlem hattına ayrılır.",
  },
  {
    q: "Vektor Omega ne zaman açılacak?",
    a: "1 Milyon bağlamlı amiral gemisi Vektor Omega şu an son performans optimizasyonu aşamasındadır. Vektor Plus üyeleri ilk dalgada doğrudan erişim kazanır.",
  },
  {
    q: "İstediğim zaman iptal edebilir miyim?",
    a: "Evet. Taahhüt yoktur; tek tıkla planını iptal edebilir ve ödediğin dönemin sonuna kadar tüm Vektor Plus özelliklerini kullanmaya devam edebilirsin.",
  },
  {
    q: "Ücretsiz Vektor AI özellikleri açık kalmaya devam edecek mi?",
    a: "Evet. Vektor Flash, Vektor Pro, Vektor Pulse, Vektor Ultra, Vektor Vision ve Vektor Video stüdyoları Başlangıç planında kullanılmaya devam eder.",
  },
];

function formatTRY(amount: number): string {
  return `₺${amount.toLocaleString("tr-TR")}`;
}

export function VektorPlusView({
  fromCodex,
  initialEmail,
  activePlan = "free",
  planExpiresAt = null,
}: VektorPlusViewProps) {
  const [billing, setBilling] = useState<BillingCycle>("yearly");
  const [checkoutPlan, setCheckoutPlan] = useState<CheckoutPlanId | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(initialEmail ?? "");
  const [invoiceType, setInvoiceType] = useState<"individual" | "corporate">(
    "individual"
  );
  const [orderRef, setOrderRef] = useState<string | null>(null);

  const plusPrice =
    billing === "yearly"
      ? CHECKOUT_PLANS.plus.yearlyMonthlyPrice
      : CHECKOUT_PLANS.plus.monthlyPrice;
  const teamPrice =
    billing === "yearly"
      ? CHECKOUT_PLANS.team.yearlyMonthlyPrice
      : CHECKOUT_PLANS.team.monthlyPrice;

  function openCheckout(planId: CheckoutPlanId) {
    setOrderRef(null);
    setCheckoutPlan(planId);
  }

  function handleCheckoutSubmit(e: FormEvent) {
    e.preventDefault();
    if (!checkoutPlan || !email.trim()) return;
    const code = `VKP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    try {
      const existing = JSON.parse(
        window.localStorage.getItem("vektor_plus_orders_v1") ?? "[]"
      ) as Array<Record<string, unknown>>;
      existing.unshift({
        orderRef: code,
        plan: checkoutPlan,
        billing,
        fullName: fullName.trim(),
        email: email.trim(),
        invoiceType,
        createdAt: new Date().toISOString(),
      });
      window.localStorage.setItem(
        "vektor_plus_orders_v1",
        JSON.stringify(existing.slice(0, 10))
      );
    } catch {
      // Non-blocking storage fallback
    }
    setOrderRef(code);
  }

  const activeCheckoutMeta = checkoutPlan ? CHECKOUT_PLANS[checkoutPlan] : null;
  const activeUnitPrice = activeCheckoutMeta
    ? billing === "yearly"
      ? activeCheckoutMeta.yearlyMonthlyPrice
      : activeCheckoutMeta.monthlyPrice
    : 0;
  const activeTotalPrice =
    billing === "yearly" ? activeUnitPrice * 12 : activeUnitPrice;

  return (
    <div className="flex min-h-dvh flex-col bg-[#090d16] text-slate-100">
      {/* Top Navigation */}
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
              Vektor Plus
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-violet-400/35 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-200">
              <Crown size={11} weight="fill" aria-hidden="true" />
              CODEX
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
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-8 sm:px-6 sm:py-12">
        {/* Active Plus / Team Membership Banner */}
        {activePlan !== "free" && (
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/12 px-5 py-3.5 text-xs text-emerald-100">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/20 text-emerald-300">
                <Crown size={18} weight="fill" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-white">
                  {activePlan === "team"
                    ? "Aktif Vektor Takım Üyeliğin Var"
                    : "Aktif Vektor Plus Üyeliğin Var"}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-200/85">
                  {planExpiresAt
                    ? `Üyeliğin ${new Date(planExpiresAt).toLocaleDateString("tr-TR")} tarihine kadar aktif.`
                    : "Üyeliğin süresiz olarak aktif tanımlanmıştır."}
                </p>
              </div>
            </div>
            <Link
              href="/codex"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              <span>Vektor Codex&apos;i Aç</span>
              <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </Link>
          </div>
        )}

        {/* Context Banner when redirected from Vektor Codex tab */}
        {fromCodex && (
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-500/40 bg-violet-500/10 px-5 py-3.5 text-xs text-violet-100">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-400/40 bg-violet-500/20 text-violet-300">
                <Code size={18} aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-white">
                  Vektor Codex, Vektor Plus üyeliğine özeldir
                </p>
                <p className="mt-0.5 text-[11px] text-violet-200/80">
                  Ayrı mühendislik ve kod mimarisi stüdyosunu açmak için Vektor
                  Plus planına geç.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openCheckout("plus")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
            >
              <span>Hemen Kilidi Aç</span>
              <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Hero Section */}
        <section className="mx-auto max-w-3xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-500/35 bg-violet-500/12 px-3.5 py-1 text-xs font-medium text-violet-200">
            <Crown size={14} weight="fill" aria-hidden="true" />
            <span>Vektor Codex · Vektor Omega Erken Erişim</span>
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-slate-50 sm:text-5xl">
            Vektor Plus ile Üretimi{" "}
            <span className="bg-gradient-to-r from-emerald-400 via-sky-400 to-violet-400 bg-clip-text text-transparent">
              Profesyonel Seviyeye
            </span>{" "}
            Taşı
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Özel <strong>Vektor Codex</strong> yazılım stüdyosuna,{" "}
            <strong>Vektor Omega (1M)</strong> ilk dalga erişimine ve öncelikli
            yüksek hızlı işlem hattına tek üyelikle sahip ol.
          </p>

          {/* Billing Cycle Toggle */}
          <div className="mt-7 inline-flex items-center rounded-2xl border border-[#1f2d4a] bg-[#0d1424] p-1">
            <button
              type="button"
              onClick={() => setBilling("monthly")}
              className={cn(
                "cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition-colors",
                billing === "monthly"
                  ? "bg-[#1a2744] text-white"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              Aylık Ödeme
            </button>
            <button
              type="button"
              onClick={() => setBilling("yearly")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors",
                billing === "yearly"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <span>Yıllık Ödeme</span>
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 font-mono text-[10px]",
                  billing === "yearly"
                    ? "bg-slate-950/20 text-slate-950"
                    : "bg-emerald-500/15 text-emerald-300"
                )}
              >
                %20 İndirim
              </span>
            </button>
          </div>
        </section>

        {/* 3 Pricing Plans */}
        <section
          aria-label="Vektor AI abonelik planları"
          className="grid grid-cols-1 gap-5 lg:grid-cols-3"
        >
          {/* Free Tier */}
          <div className="flex flex-col rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100">
                Başlangıç
              </h2>
              <span className="rounded-full border border-[#243557] bg-[#11192c] px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
                Aktif Plan
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Günlük sohbet, görsel ve video üretimi için temel çalışma alanı.
            </p>

            <div className="mt-5 flex items-baseline gap-1">
              <span className="font-mono text-3xl font-bold text-slate-50">
                ₺0
              </span>
              <span className="text-xs text-slate-400">/ ay</span>
            </div>

            <ul className="mt-6 flex-1 space-y-2.5 text-xs text-slate-300">
              {[
                "Vektor Flash, Pro, Pulse, Prime, Air, Ultra & Spark",
                "Çok modlu görsel ve PDF belge analizi",
                "Vektor Vision görsel stüdyosu",
                "Vektor Video & Vektor Voice stüdyosu",
                "Tarayıcı ve Vektor Bulut sohbet geçmişi",
              ].map((feat) => (
                <li key={feat} className="flex items-start gap-2">
                  <Check
                    size={15}
                    weight="bold"
                    className="mt-0.5 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            <Link
              href="/"
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#253659] bg-[#11192b] px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white"
            >
              <span>Çalışma Alanına Dön</span>
            </Link>
          </div>

          {/* Vektor Plus (Highlighted Flagship Tier) */}
          <div className="relative flex flex-col rounded-2xl border-2 border-emerald-500/65 bg-gradient-to-b from-[#111d36] via-[#0e172b] to-[#0d1424] p-6 shadow-2xl shadow-emerald-500/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown
                  size={18}
                  weight="fill"
                  className="text-emerald-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-bold text-white">Vektor Plus</h2>
              </div>
              <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-950">
                EN POPÜLER
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-300">
              Profesyonel yazılımcılar, içerik üreticileri ve ileri seviye
              ekipler için.
            </p>

            <div className="mt-5 flex items-baseline gap-1.5">
              <span className="font-mono text-4xl font-bold text-white">
                {formatTRY(plusPrice)}
              </span>
              <span className="text-xs text-slate-400">/ ay</span>
              {billing === "yearly" && (
                <span className="ml-1 font-mono text-xs text-slate-500 line-through">
                  {formatTRY(CHECKOUT_PLANS.plus.monthlyPrice)}
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-[11px] text-emerald-300">
              {billing === "yearly"
                ? `Yıllık ${formatTRY(plusPrice * 12)} tek ödeme · KDV dahil`
                : "İstediğin zaman iptal · KDV dahil"}
            </p>

            <ul className="mt-6 flex-1 space-y-2.5 text-xs text-slate-100">
              {[
                "Ayrı Vektor Codex yazılım & mimari stüdyosu",
                "Vektor Omega (1M bağlam) ilk dalga erken erişim",
                "Öncelikli yüksek hızlı çıkarım ve düşük gecikme hattı",
                "Vektor Voice HD stüdyo seslendirme önceliği",
                "Sınırsız bulut sohbet, şablon ve video proje arşivi",
                "Ticari kullanım hakkı & öncelikli teknik destek",
              ].map((feat) => (
                <li key={feat} className="flex items-start gap-2">
                  <CheckCircle
                    size={15}
                    weight="fill"
                    className="mt-0.5 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => openCheckout("plus")}
              className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              <Sparkle size={16} weight="fill" aria-hidden="true" />
              <span>Vektor Plus Satın Al</span>
            </button>
          </div>

          {/* Vektor Team / Enterprise */}
          <div className="flex flex-col rounded-2xl border border-[#243254] bg-[#0d1424] p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Buildings
                  size={17}
                  className="text-violet-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-slate-100">
                  Vektor Takım
                </h2>
              </div>
              <span className="rounded-full border border-violet-500/35 bg-violet-500/12 px-2.5 py-0.5 font-mono text-[10px] text-violet-200">
                5+ Üye
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Ajanslar, yazılım ekipleri ve kurumsal stüdyolar için ortak alan.
            </p>

            <div className="mt-5 flex items-baseline gap-1.5">
              <span className="font-mono text-3xl font-bold text-slate-50">
                {formatTRY(teamPrice)}
              </span>
              <span className="text-xs text-slate-400">/ ay</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              {billing === "yearly"
                ? `Yıllık ${formatTRY(teamPrice * 12)} · Kurumsal e-fatura`
                : "Aylık kurumsal e-fatura destekli"}
            </p>

            <ul className="mt-6 flex-1 space-y-2.5 text-xs text-slate-300">
              {[
                "Vektor Plus'taki tüm özellikler + Vektor Codex",
                "5 kullanıcıya kadar ekip yönetimi ve rol yetkileri",
                "Ortak Prompt Kütüphanesi ve marka/kanal sesi profilleri",
                "Vektor API erişimi ve özel model yönlendirme",
                "Öncelikli kurumsal SLA ve faturalandırma",
              ].map((feat) => (
                <li key={feat} className="flex items-start gap-2">
                  <Check
                    size={15}
                    weight="bold"
                    className="mt-0.5 shrink-0 text-violet-400"
                    aria-hidden="true"
                  />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => openCheckout("team")}
              className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-violet-500/45 bg-violet-500/15 px-4 py-2.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-500/25"
            >
              <Lightning size={15} weight="fill" aria-hidden="true" />
              <span>Vektor Takım Başvurusu</span>
            </button>
          </div>
        </section>

        {/* Vektor Codex Showcase */}
        <section className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/35 bg-violet-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-violet-200">
                <Code size={12} aria-hidden="true" />
                VEKTOR CODEX STÜDYOSU
              </span>
              <h2 className="mt-2 text-lg font-semibold text-slate-50 sm:text-xl">
                Sohbetten Bağımsız, Mühendislik Odaklı Kodlama Ortamı
              </h2>
            </div>
            <button
              type="button"
              onClick={() => openCheckout("plus")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              <span>Vektor Plus ile Aç</span>
              <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {CODEX_CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="rounded-xl border border-[#1d2b46] bg-[#0a101f] p-4"
                >
                  <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/12 text-violet-300">
                    <Icon size={18} aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    {cap.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {cap.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* FAQ */}
        <section className="space-y-4">
          <h2 className="text-center text-lg font-semibold text-slate-100">
            Sıkça Sorulan Sorular
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FAQ_ITEMS.map((item) => (
              <div
                key={item.q}
                className="rounded-2xl border border-[#1d2a45] bg-[#0d1424] p-5"
              >
                <h3 className="text-xs font-semibold text-slate-100">
                  {item.q}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Checkout / Order Request Modal */}
      {checkoutPlan && activeCheckoutMeta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Vektor Plus satın alma"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setCheckoutPlan(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[#243557] bg-[#0d1424] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#1c2842] bg-[#0a101f] px-5 py-4">
              <div className="flex items-center gap-2">
                <Crown
                  size={18}
                  weight="fill"
                  className="text-emerald-400"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-slate-50">
                  {activeCheckoutMeta.name} — Satın Alma
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                aria-label="Kapat"
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-[#162138] hover:text-white"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {orderRef ? (
              <div className="space-y-4 p-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-400">
                  <CheckCircle size={28} weight="fill" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="text-base font-semibold text-white">
                    Sipariş Talebin Alındı
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    <strong>{email}</strong> adresine{" "}
                    <strong>{activeCheckoutMeta.name}</strong> güvenli ödeme
                    bağlantısı ve aktivasyon bilgileri iletilecektir.
                  </p>
                </div>
                <div className="rounded-xl border border-[#1f2d4a] bg-[#090d16] px-4 py-2.5 font-mono text-xs text-emerald-300">
                  Referans Kodu: {orderRef}
                </div>
                <button
                  type="button"
                  onClick={() => setCheckoutPlan(null)}
                  className="w-full cursor-pointer rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                >
                  Tamam
                </button>
              </div>
            ) : (
              <form onSubmit={handleCheckoutSubmit} className="space-y-4 p-5">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">
                      {activeCheckoutMeta.name} (
                      {billing === "yearly" ? "Yıllık" : "Aylık"})
                    </span>
                    <span className="font-mono text-sm font-bold text-emerald-300">
                      {formatTRY(activeTotalPrice)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    {activeCheckoutMeta.subtitle}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="plus-fullname"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Ad Soyad
                  </label>
                  <input
                    id="plus-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Örn: Eren Uğur"
                    className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="plus-email"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    E-posta Adresi (Hesap Aktivasyonu)
                  </label>
                  <input
                    id="plus-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@alanadi.com"
                    className="w-full rounded-xl border border-[#243454] bg-[#090d16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setInvoiceType("individual")}
                    className={cn(
                      "cursor-pointer rounded-xl border px-3 py-2 text-xs font-medium transition-colors",
                      invoiceType === "individual"
                        ? "border-sky-400/60 bg-[#15223d] text-sky-200"
                        : "border-[#1f2d4a] bg-[#0a101f] text-slate-400"
                    )}
                  >
                    Bireysel Fatura
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvoiceType("corporate")}
                    className={cn(
                      "cursor-pointer rounded-xl border px-3 py-2 text-xs font-medium transition-colors",
                      invoiceType === "corporate"
                        ? "border-sky-400/60 bg-[#15223d] text-sky-200"
                        : "border-[#1f2d4a] bg-[#0a101f] text-slate-400"
                    )}
                  >
                    Kurumsal Fatura
                  </button>
                </div>

                <button
                  type="submit"
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                >
                  <LockSimple size={14} weight="bold" aria-hidden="true" />
                  <span>Güvenli Sipariş Oluştur ({formatTRY(activeTotalPrice)})</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
