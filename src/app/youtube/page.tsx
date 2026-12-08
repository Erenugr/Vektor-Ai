import type { Metadata } from "next";
import { YouTubeStudio } from "@/components/youtube/youtube-studio";

export const metadata: Metadata = {
  title: "Vektor Video",
  description:
    "Vektor Video Stüdyosu ile sınırsız sahneli senaryo, 21 kanca skorlayıcı, Vektor Vision görselleri, Vektor Voice AI seslendirme ve indirilebilir sesli video.",
};

export default function YouTubePage() {
  return <YouTubeStudio />;
}
