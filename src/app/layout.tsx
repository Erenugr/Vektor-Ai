import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

function resolveMetadataBase(): URL {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");

  try {
    return new URL(raw);
  } catch {
    return new URL("http://localhost:3000");
  }
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: "Vektor AI",
  title: {
    default: "Vektor AI — Çok Modelli Yapay Zekâ Çalışma Alanı",
    template: "%s · Vektor AI",
  },
  description:
    "Google Gemini, Groq Cloud, OpenRouter ücretsiz modelleri ve Cloudflare FLUX Görsel Stüdyosu'nu tek arayüzde buluşturan hızlı yapay zekâ çalışma alanı.",
  keywords: [
    "Vektor AI",
    "yapay zeka",
    "Gemini",
    "Groq",
    "OpenRouter",
    "FLUX",
    "AI sohbet",
    "görsel üretim",
  ],
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: "Vektor AI",
    title: "Vektor AI — Çok Modelli Yapay Zekâ Çalışma Alanı",
    description:
      "Google Gemini, Groq Cloud, OpenRouter ve Cloudflare FLUX Görsel Stüdyosu tek hızlı arayüzde.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Vektor AI — Çok Modelli Yapay Zekâ Çalışma Alanı",
    description:
      "Çok modelli AI sohbet, multimodal dosya/görsel analizi ve FLUX Görsel Stüdyosu.",
  },
};

export const viewport: Viewport = {
  themeColor: "#090d16",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      className={`dark ${ibmPlexSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#090d16] text-slate-100 antialiased selection:bg-sky-500/30 selection:text-sky-100">
        {children}
      </body>
    </html>
  );
}
