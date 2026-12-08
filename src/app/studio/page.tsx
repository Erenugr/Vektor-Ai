import type { Metadata } from "next";
import { ImageStudio } from "@/components/studio/image-studio";

export const metadata: Metadata = {
  title: "Vektor Vision",
  description:
    "Vektor Vision Flash, Vision Pro, Vision Studio ve Vision Art modelleriyle yüksek çözünürlüklü yapay zekâ görsel üretim stüdyosu.",
};

export default function StudioPage() {
  return <ImageStudio />;
}
