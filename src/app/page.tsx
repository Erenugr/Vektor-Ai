import { VektorWorkspace } from "@/components/chat/vektor-workspace";
import { getAdminPanelPath } from "@/lib/admin/pin";
import { getUserEntitlements } from "@/lib/auth/roles";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/types/chat";

export default async function HomePage() {
  let initialUser: UserProfile | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user?.email) {
        const ent = getUserEntitlements(user);
        initialUser = {
          id: user.id,
          email: user.email,
          role: ent.role,
          plan: ent.effectivePlan,
          planExpiresAt: ent.planExpiresAt,
          isAdmin: ent.isAdmin,
          adminPath: ent.isAdmin ? getAdminPanelPath() : null,
        };
      }
    }
  } catch {
    initialUser = null;
  }

  return <VektorWorkspace initialUser={initialUser} />;
}
