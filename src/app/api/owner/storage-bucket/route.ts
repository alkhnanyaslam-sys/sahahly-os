import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiSuperAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * إصلاح إعداد حاوية التخزين (مؤقت): إضافة text/plain لأنواع ملفات mark-schemes،
 * عشان كاش نص نموذج الإجابة يقدر يتخزن جانب ملف النموذج.
 * محمي بصلاحية المالك، ومش بيمسح ولا بيغيّر أي نوع موجود.
 */
const BUCKET = "mark-schemes";
const HEADERS = { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

export async function POST(_request: NextRequest) {
  try {
    await requireApiSuperAdmin();
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: HEADERS });
    }
    return NextResponse.json({ error: "غير مسموح" }, { status: 403, headers: HEADERS });
  }

  const admin = createAdminClient();
  const { data: bucket, error: readError } = await admin.storage.getBucket(BUCKET);
  if (readError || !bucket) {
    return NextResponse.json(
      { error: `مقدرناش نقرا الحاوية: ${readError?.message ?? "غير معروف"}` },
      { status: 500, headers: HEADERS }
    );
  }

  const before = (bucket.allowed_mime_types as string[] | null) ?? null;
  if (before && before.includes("text/plain")) {
    return NextResponse.json({ changed: false, before }, { headers: HEADERS });
  }

  const after = Array.from(new Set([...(before ?? []), "text/plain"]));
  const { error: updateError } = await admin.storage.updateBucket(BUCKET, {
    public: false,
    allowedMimeTypes: after,
  });

  if (updateError) {
    return NextResponse.json(
      { error: `مقدرناش نحدّث الحاوية: ${updateError.message}` },
      { status: 500, headers: HEADERS }
    );
  }

  const { data: verify } = await admin.storage.getBucket(BUCKET);
  return NextResponse.json(
    { changed: true, before, after, verified: verify?.allowed_mime_types ?? null },
    { headers: HEADERS }
  );
}
