import Link from "next/link";
import { VektorLogo } from "@/components/brand/vektor-logo";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#090d16] px-4 text-center">
      <VektorLogo size={48} className="mb-4" />
      <p className="font-mono text-xs uppercase tracking-widest text-sky-400">
        404
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-50">
        Sayfa bulunamadı
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        Aradığın sayfa taşınmış veya mevcut değil. Ana Vektor AI çalışma alanına
        dönebilirsin.
      </p>
      <Link
        href="/"
        className="mt-6 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
      >
        Ana Sayfaya Dön
      </Link>
    </main>
  );
}
