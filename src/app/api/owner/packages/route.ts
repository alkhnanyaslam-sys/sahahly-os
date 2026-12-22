import { firstZodError } from "@/lib/validation";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { revalidateTag } from "next/cache";
import { PACKAGE_IDS, packagesStateFresh, type PackageKind } from "@/lib/packages";

export const runtime = "nodejs";

const HEADERS = { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

const bodySchema = z.object({
  kind: z.enum(["teacher", "student"]),
  id: z.string().min(1),
  enabled: z.boolean(),
});

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/** تشغيل/إيقاف باقة من إعدادات المالك. المالك بس. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);

  try {
    await requireApiAdminScope("subscriptions.manage");
  } catch (error) {
    if (error instanceof ApiAuthError) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
    return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("الطلب مش مظبوط. جرّب تاني.", 400);
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return fail(firstZodError(parsed.error, "الطلب مش مظبوط."), 400);

  const { kind, id, enabled } = parsed.data as { kind: PackageKind; id: string; enabled: boolean };
  if (!PACKAGE_IDS[kind].includes(id)) return fail("الباقة مش معروفة.", 400);

  const current = await packagesStateFresh();
  const next = { ...current, [kind]: { ...(current[kind] ?? {}), [id]: enabled } };

  const admin = createAdminClient();
  // eslint-disable-next-line
  const settings = admin.from("platform_settings") as any;
  const { error } = await settings.update({ packages: next }).eq("id", 1);
  if (error) return fail("مقدرناش نحفظ التغيير. جرّب تاني.", 500);
  revalidateTag("packages-state");

  return NextResponse.json({ ok: true, kind, id, enabled, packages: next }, { headers: HEADERS });
}

/** الحالة الحالية لكل الباقات، لشاشة المالك. */
export async function GET() {
  try {
    await requireApiAdminScope("subscriptions.manage");
  } catch {
    return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  }
  const state = await packagesStateFresh();
  const all = (Object.keys(PACKAGE_IDS) as PackageKind[]).map((kind) => ({
    kind,
    packages: PACKAGE_IDS[kind].map((id) => ({ id, enabled: state?.[kind]?.[id] !== false })),
  }));
  return NextResponse.json({ ok: true, packages: all }, { headers: HEADERS });
}
