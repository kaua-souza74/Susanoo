import { NextResponse } from "next/server";
import { getAdminServiceClient } from "@/lib/admin/server";
import { listAdminUserIds } from "@/lib/admin/access";
import { SUPPORT_AVATAR_BUCKET, SUPPORT_AVATAR_FOLDER, SUPPORT_AVATAR_PREFIX } from "@/lib/branding/support-avatar";

/**
 * Public: returns the support avatar URL (or null). Read-only, exposes no user data beyond a public image URL.
 * Order: the dedicated support photo set in the admin chat; otherwise the profile photo of the
 * admin who most recently updated their account.
 */
export async function GET() {
  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase.storage
      .from(SUPPORT_AVATAR_BUCKET)
      .list(SUPPORT_AVATAR_FOLDER, { search: SUPPORT_AVATAR_PREFIX, sortBy: { column: "created_at", order: "desc" }, limit: 1 });
    if (error) throw error;
    const file = data?.find(item => item.name.startsWith(SUPPORT_AVATAR_PREFIX));
    let url = file
      ? supabase.storage.from(SUPPORT_AVATAR_BUCKET).getPublicUrl(`${SUPPORT_AVATAR_FOLDER}/${file.name}`).data.publicUrl
      : null;

    if (!url) {
      const ids = listAdminUserIds();
      const [{ data: profiles }, users] = await Promise.all([
        supabase.from("profiles").select("id, avatar_url").in("id", ids),
        Promise.all(ids.map(id => supabase.auth.admin.getUserById(id).then(r => r.data.user).catch(() => null))),
      ]);
      const updatedAt = new Map(users.filter(Boolean).map(user => [user!.id, Date.parse(user!.updated_at ?? "") || 0]));
      const candidate = (profiles ?? [])
        .filter(profile => typeof profile.avatar_url === "string" && /^https:\/\//.test(profile.avatar_url))
        .sort((a, b) => (updatedAt.get(b.id) ?? 0) - (updatedAt.get(a.id) ?? 0))[0];
      url = candidate?.avatar_url ?? null;
    }

    return NextResponse.json({ url }, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=300" } });
  } catch {
    return NextResponse.json({ url: null }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
}
