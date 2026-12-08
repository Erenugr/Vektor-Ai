import type { Metadata } from "next";
import { StatusDashboard } from "@/components/status/status-dashboard";

export const metadata: Metadata = {
  title: "Sistem & Kota Durumu — Vektor AI",
  description:
    "Upstash Redis canlı kota takibi, sağlayıcı sağlık kontrolleri ve Vercel yayın durumu.",
};

export default function StatusPage() {
  return <StatusDashboard />;
}
