import type { Metadata } from "next";
import { ImageStudio } from "@/components/studio/image-studio";

export const metadata: Metadata = {
  title: "Görsel Stüdyosu — Vektor AI",
  description:
    "Cloudflare Workers AI (FLUX.2, FLUX.1, Leonardo Phoenix & Lucid Origin) ile ücretsiz yapay zekâ görsel üretim stüdyosu.",
};

export default function StudioPage() {
  return <ImageStudio />;
}
