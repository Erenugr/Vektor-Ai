import type { Metadata } from "next";
import {
  AdminAccessGate,
  AdminDashboard,
} from "@/components/admin/admin-dashboard";
import { getAdminEmails, isUserAdmin } from "@/lib/auth/roles";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Vektor Yönetim Paneli",
  description:
    "Vektor AI yönetici paneli — kullanıcı rolleri, manuel Vektor Plus üyelik yönetimi ve sistem denetim günlüğü.",
};

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const supabase = await createSupabaseServerClient();
  let user = null;

  if (supabase) {
    try {
      const { data } = await supabase.auth.getUser();
      user = data.user ?? null;
    } catch {
      user = null;
    }
  }

  const hasAdminEmailsConfigured = getAdminEmails().length > 0;

  if (!user) {
    return (
      <AdminAccessGate
        mode="unauthenticated"
        hasAdminEmailsConfigured={hasAdminEmailsConfigured}
      />
    );
  }

  if (!isUserAdmin(user)) {
    return (
      <AdminAccessGate
        mode="forbidden"
        userEmail={user.email}
        hasAdminEmailsConfigured={hasAdminEmailsConfigured}
      />
    );
  }

  return (
    <AdminDashboard
      actorId={user.id}
      actorEmail={user.email ?? "admin"}
      serviceRoleConfigured={isSupabaseAdminConfigured()}
    />
  );
}
