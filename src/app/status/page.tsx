import type { Metadata } from "next";
import { StatusDashboard } from "@/components/status/status-dashboard";

export const metadata: Metadata = {
  title: "Sistem Durumu",
  description:
    "Vektor AI motorları canlı sağlık durumu, gecikme ölçümü ve günlük kullanım telemetrisi.",
};

export default function StatusPage() {
  return <StatusDashboard />;
}
