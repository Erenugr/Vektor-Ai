import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { AdminPinGate } from "@/components/admin/admin-pin-gate";
import {
  hasValidAdminPinCookie,
  isAdminPinEnabled,
  isMatchingAdminSlug,
} from "@/lib/admin/pin";
import { isUserAdmin } from "@/lib/auth/roles";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Vektor AI",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export const dynamic = "force-dynamic";

interface SecretAdminPageProps {
  params: Promise<{ secret: string }>;
}

/**
 * Stealth Admin Route:
 * - Only responds on the exact secret slug defined in `ADMIN_PANEL_SLUG`.
 * - Returns genuine 404 Not Found for `/admin`, wrong slugs, unauthenticated visitors,
 *   and non-admin users so scanners cannot detect panel existence.
 * - Requires 2nd-layer `ADMIN_ACCESS_PIN` unlock when configured.
 */
export default async function SecretAdminPage({
  params,
}: SecretAdminPageProps) {
  const { secret } = await params;

  if (!isMatchingAdminSlug(secret)) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    notFound();
  }

  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user ?? null;
  } catch {
    user = null;
  }

  // Stealth 404 for anyone who is not an authenticated admin
  if (!user || !isUserAdmin(user)) {
    notFound();
  }

  const pinEnabled = isAdminPinEnabled();
  if (pinEnabled) {
    const unlocked = await hasValidAdminPinCookie(user.id);
    if (!unlocked) {
      return <AdminPinGate actorEmail={user.email ?? "admin"} />;
    }
  }

  return (
    <AdminDashboard
      actorId={user.id}
      actorEmail={user.email ?? "admin"}
      serviceRoleConfigured={isSupabaseAdminConfigured()}
      pinEnabled={pinEnabled}
    />
  );
}
