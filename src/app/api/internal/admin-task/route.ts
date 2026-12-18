import { createAdminClient } from "@/lib/supabase/server";
import { OWNER_EMAIL } from "@/lib/owner-email";

export const runtime = "nodejs";
export const maxDuration = 60;

/** أداة تشخيص/إصلاح مؤقتة لصاحب المنصة فقط، محمية بتوكن في البيئة وتُزال بعد الاستخدام. */
export async function POST(request: Request) {
  const token = process.env.ADMIN_TASK_TOKEN;
  if (!token || request.headers.get("x-admin-token") !== token) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  // جداول لوحة المالك مش في أنواع قاعدة البيانات المولّدة، فبنستخدم عميل غير مقيّد هنا.
  const admin = createAdminClient() as unknown as {
    from: (table: string) => any;
    auth: { admin: { listUsers: (args: { page: number; perPage: number }) => Promise<{ data: { users: Array<{ id: string; email?: string | null }>; length?: number } | null }> } };
  };

  // حساب المالك من البريد الثابت في الكود، ومفيش أي حساب تاني.
  let ownerId: string | null = null;
  let page = 1;
  while (!ownerId && page <= 20) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (!data) break;
    const found = data.users.find(
      (u) => (u.email ?? "").trim().toLowerCase() === OWNER_EMAIL.toLowerCase()
    );
    if (found) ownerId = found.id;
    if (data.users.length < 200) break;
    page += 1;
  }
  if (!ownerId) return Response.json({ ok: false, note: "مفيش حساب بالبريد" }, { status: 404 });

  const { data: membership, error: membershipError } = await admin
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", ownerId)
    .maybeSingle();

  const { data: settings, error: settingsError } = await admin
    .from("platform_settings")
    .select("require_owner_mfa, owner_idle_timeout_seconds")
    .eq("id", 1)
    .maybeSingle();

  const before = {
    owner_id: ownerId,
    membership: membership?.user_id ?? null,
    membership_error: membershipError?.message ?? null,
    settings: settings ?? null,
    settings_error: settingsError?.message ?? null,
    internal_secret_len: (process.env.INTERNAL_API_SECRET ?? "").length,
  };

  const action = new URL(request.url).searchParams.get("action");
  if (action !== "grant") return Response.json({ ok: true, before });

  if (membership?.user_id) return Response.json({ ok: true, before, granted: false, note: "العضوية موجودة" });

  const { error: insertError } = await admin
    .from("platform_admins")
    .insert({ user_id: ownerId });

  if (insertError) {
    return Response.json({ ok: false, before, error: insertError.message }, { status: 500 });
  }

  return Response.json({ ok: true, before, granted: true });
}
