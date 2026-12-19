import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiSuperAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { EXTERNAL_BOOKS_BUCKET } from "@/lib/external-books";

export const runtime = "nodejs";

const HEADERS = { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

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

/**
 * حذف كتاب خارجي واحد.
 *
 * بيحذف الملف والتقاطيع بتاعته هو بس — بالـ id اللي المالك اختاره من القايمة.
 * مفيش حذف جماعي هنا، ومفيش أي مسار تاني بيحذف كتب.
 */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);
  try {
    await requireApiSuperAdmin();
  } catch (error) {
    if (error instanceof ApiAuthError) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
    return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("معرّف الكتاب مش مظبوط.", 400);

  const admin = createAdminClient();
  const { data: book } = await (admin.from("external_books") as any)
    .select("id, storage_path, title")
    .eq("id", id)
    .maybeSingle();

  if (!book) return fail("الكتاب مش موجود.", 404);

  if (book.storage_path) {
    await admin.storage.from(EXTERNAL_BOOKS_BUCKET).remove([book.storage_path]);
  }

  const removed = await (admin.from("external_books") as any).delete().eq("id", id);
  if (removed.error) return fail(`مقدرناش نحذف الكتاب: ${removed.error.message}`, 500);

  return NextResponse.json({ deleted: true, id, title: book.title }, { headers: HEADERS });
}
