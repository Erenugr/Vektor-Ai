import type { Metadata } from "next";
import { CodexStudio } from "@/components/codex/codex-studio";

export const metadata: Metadata = {
  title: "Vektor Codex — Yapay Zekâ Kod Stüdyosu",
  description:
    "Vektor Codex ile çoklu dosya kod üret, canlı önizlemede anında çalıştır, konsol hatalarını tek tıkla düzelt ve tek dosya HTML olarak indir.",
};

export default function CodexPage() {
  return <CodexStudio />;
}
