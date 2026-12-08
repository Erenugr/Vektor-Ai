import { VektorWorkspace } from "@/components/chat/vektor-workspace";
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
        initialUser = {
          id: user.id,
          email: user.email,
        };
      }
    }
  } catch {
    initialUser = null;
  }

  return <VektorWorkspace initialUser={initialUser} />;
}
