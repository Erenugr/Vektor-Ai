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
    default: "Vektor AI — Yapay Zekâ Çalışma Alanı",
    template: "%s · Vektor AI",
  },
  description:
    "Vektor Flash, Vektor Codex, Vektor Vision ve Vektor Video modellerini tek hızlı çalışma alanında buluşturan yeni nesil yapay zekâ platformu.",
  keywords: [
    "Vektor AI",
    "Vektor Flash",
    "Vektor Codex",
    "Vektor Vision",
    "Vektor Video",
    "Vektor Voice",
    "yapay zeka",
    "AI sohbet",
    "görsel üretim",
    "video üretim",
  ],
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: "Vektor AI",
    title: "Vektor AI — Yapay Zekâ Çalışma Alanı",
    description:
      "Vektor Flash, Vektor Codex, Vektor Vision ve Vektor Video tek hızlı arayüzde.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Vektor AI — Yapay Zekâ Çalışma Alanı",
    description:
      "Vektor AI dil modelleri, çok modlu belge analizi, Vektor Vision ve Vektor Video Stüdyosu.",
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
