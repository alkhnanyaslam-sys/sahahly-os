import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { EXTERNAL_BOOKS_BUCKET, ORIGIN_TYPES } from "@/lib/external-books";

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
    await requireApiAdminScope("books.manage");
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
    const removedFile = await admin.storage.from(EXTERNAL_BOOKS_BUCKET).remove([book.storage_path]);
    if (removedFile.error) {
      // الملف ما اتمسحش: الصف يفضل مكانه عشان الكتاب ما يختفيش من القايمة
      // وملفه يفضل يتيم في المخزن من غير سجل.
      return fail(`مقدرناش نمسح ملف الكتاب، فالكتاب لسه موجود: ${removedFile.error.message}`, 500);
    }
  }

  const removed = await (admin.from("external_books") as any).delete().eq("id", id);
  if (removed.error) return fail(`مقدرناش نحذف الكتاب: ${removed.error.message}`, 500);

  return NextResponse.json({ deleted: true, id, title: book.title }, { headers: HEADERS });
}

/**
 * تصحيح تصنيف كتاب: المالك بيعدّل اللي التعرّف التلقائي حدده.
 * تعديل بيانات صف واحد بالـ id، مفيش تعديل جماعي.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);
  try {
    await requireApiAdminScope("books.manage");
  } catch (error) {
    if (error instanceof ApiAuthError) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
    return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("معرّف الكتاب مش مظبوط.", 400);

  let body: any;
  try {
    body = await request.json();
  } catch {
    return fail("الطلب مش مظبوط.", 400);
  }

  const admin = createAdminClient();
  const { data: book } = await (admin.from("external_books") as any)
    .select("id, origin_type, origin_note")
    .eq("id", id)
    .maybeSingle();
  if (!book) return fail("الكتاب مش موجود.", 404);

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  // حقل مبعوت بقيمة غير صالحة بيترفض، مش بيتنسي ويرجع «اتحفظ» وهمي.
  if (body?.title !== undefined) {
    if (typeof body.title !== "string" || body.title.trim().length < 2) return fail("اسم الكتاب لازم يكون حرفين على الأقل.", 400);
    patch.title = body.title.trim().slice(0, 200);
  }
  if (body?.publisher !== undefined) {
    if (typeof body.publisher !== "string" || body.publisher.trim().length < 2) return fail("اسم الناشر لازم يكون حرفين على الأقل.", 400);
    patch.publisher = body.publisher.trim().slice(0, 120);
  }
  if (body?.bookType !== undefined) {
    if (body.bookType !== "شرح" && body.bookType !== "أسئلة") return fail("نوع الكتاب لازم يكون شرح أو أسئلة.", 400);
    patch.book_type = body.bookType;
  }

  if (body?.originType !== undefined || body?.originNote !== undefined) {
    // تعديل جزئي بيكمّل على المحفوظ، مش بيصفّر الحقل اللي ما اتبعتش
    // ويقفل الكتاب بالغلط.
    const originType = body?.originType !== undefined
      ? String(body.originType ?? "").trim()
      : String(book.origin_type ?? "").trim();
    const originNote = body?.originNote !== undefined
      ? String(body.originNote ?? "").trim()
      : String(book.origin_note ?? "").trim();
    if (originType && !(ORIGIN_TYPES as readonly string[]).includes(originType)) {
      return fail("نوع المصدر مش معروف.", 400);
    }
    const validType = (ORIGIN_TYPES as readonly string[]).includes(originType);
    patch.origin_type = validType ? originType : null;
    patch.origin_note = originNote.length > 0 ? originNote.slice(0, 300) : null;
    patch.active = validType && originNote.length > 0;
  }

  if (typeof body?.stageId === "string" || typeof body?.gradeId === "string" || typeof body?.subjectId === "string") {
    const stageId = String(body?.stageId ?? "");
    const gradeId = String(body?.gradeId ?? "");
    const subjectId = String(body?.subjectId ?? "");

    const [stageRow, gradeRow, subjectRow] = (await Promise.all([
      (admin.from("education_stages") as any).select("id, name").eq("id", stageId).maybeSingle(),
      (admin.from("education_grades") as any).select("id, name, stage_id").eq("id", gradeId).maybeSingle(),
      (admin.from("subjects") as any).select("id, name").eq("id", subjectId).maybeSingle(),
    ])) as { data: { id: string; name: string; stage_id?: string } | null }[];

    if (!stageRow?.data || !gradeRow?.data || !subjectRow?.data) {
      return fail("اختار المرحلة والصف والمادة كلهم.", 400);
    }
    if (gradeRow.data.stage_id !== stageId) return fail("الصف ده مش تابع للمرحلة المختارة.", 400);

    patch.stage_id = stageId;
    patch.grade_id = gradeId;
    patch.subject_id = subjectId;
    patch.stage_label = stageRow.data.name;
    patch.grade_label = gradeRow.data.name;
    patch.subject_label = subjectRow.data.name;
  }

  if (Object.keys(patch).length <= 1) {
    return fail("مفيش تعديل معروف في الطلب.", 400);
  }

  const updated = await (admin.from("external_books") as any)
    .update(patch)
    .eq("id", id)
    .select("id, title, publisher, book_type, stage_label, grade_label, subject_label, status, chunk_count, origin_type, origin_note, active")
    .single();

  if (updated.error) return fail(`مقدرناش نحفظ التعديل: ${updated.error.message}`, 500);
  return NextResponse.json({ book: updated.data }, { headers: HEADERS });
}
