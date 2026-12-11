import type { Metadata } from "next";
import { VektorPlusView } from "@/components/plus/vektor-plus-view";
import { getUserEntitlements, type VektorPlan } from "@/lib/auth/roles";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Vektor Plus",
  description:
    "Vektor Plus ile özel Vektor Codex yazılım stüdyosuna, Vektor Omega erken erişimine ve öncelikli stüdyo motorlarına geç.",
};

interface PlusPageProps {
  searchParams: Promise<{ from?: string }>;
}

export default async function PlusPage({ searchParams }: PlusPageProps) {
  const params = await searchParams;
  const fromCodex = params.from === "codex";

  let userEmail: string | null = null;
  let activePlan: VektorPlan = "free";
  let planExpiresAt: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      userEmail = user?.email ?? null;
      if (user) {
        const ent = getUserEntitlements(user);
        activePlan = ent.effectivePlan;
        planExpiresAt = ent.planExpiresAt;
      }
    }
  } catch {
    userEmail = null;
  }

  return (
    <VektorPlusView
      fromCodex={fromCodex}
      initialEmail={userEmail}
      activePlan={activePlan}
      planExpiresAt={planExpiresAt}
    />
  );
}
