import type { Metadata } from "next";
import { YouTubeStudio } from "@/components/youtube/youtube-studio";

export const metadata: Metadata = {
  title: "YouTube Video Stüdyosu",
  description:
    "YouTube Agent Skill ile fikirden senaryoya, 21 kanca skorlayıcıya, FLUX sahne görsellerine ve indirilebilir WebM videoya tek stüdyo.",
};

export default function YouTubePage() {
  return <YouTubeStudio />;
}
