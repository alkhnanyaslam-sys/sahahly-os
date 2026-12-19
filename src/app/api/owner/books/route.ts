import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiSuperAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import {
  BOOK_TYPES,
  EXTERNAL_BOOKS_BUCKET,
  MAX_BOOK_BYTES,
  type BookType,
} from "@/lib/external-books";

export const runtime = "nodejs";
export const maxDuration = 60;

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

async function requireOwner() {
  try {
    await requireApiSuperAdmin();
    return null;
  } catch (error) {
    if (error instanceof ApiAuthError) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
    return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  }
}

/** قايمة الكتب الخارجية للمالك. */
export async function GET() {
  const denied = await requireOwner();
  if (denied) return denied;

  const admin = createAdminClient();
  const { data, error } = await (admin.from("external_books") as any)
    .select(
      "id, title, publisher, book_type, stage_id, grade_id, subject_id, stage_label, grade_label, subject_label, file_name, byte_size, page_count, chunk_count, status, index_note, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) return fail("مقدرناش نقرا قايمة الكتب.", 500);

  const books = data ?? [];
  const indexed = books.filter((book: any) => book.status === "indexed").length;
  const chunks = books.reduce((sum: number, book: any) => sum + (book.chunk_count ?? 0), 0);
  return NextResponse.json({ books, indexed, chunks }, { headers: HEADERS });
}

/**
 * رفع كتاب خارجي.
 *
 * الملف بيروح لمخزن خاص (مش الريبو)، والصف بيتسجل بحالة uploaded لحد ما
 * الفهرسة تخلص. التصنيف إجباري: مرحلة وصف ومادة وناشر ونوع كتاب، لأن
 * الاسترجاع وقت التوليد بيفلتر عليهم.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);
  const denied = await requireOwner();
  if (denied) return denied;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("الرفع مش مظبوط. جرّب تاني.", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File)) return fail("مفيش ملف في الطلب.", 400);
  if (file.size === 0) return fail("الملف فاضي.", 400);
  if (file.size > MAX_BOOK_BYTES) return fail("حجم الملف أكبر من 100 ميجا.", 400);

  const head = Buffer.from(await file.slice(0, 5).arrayBuffer());
  if (head.toString("latin1") !== "%PDF-") return fail("الملف لازم يكون PDF.", 400);

  const title = String(form.get("title") ?? "").trim();
  const publisher = String(form.get("publisher") ?? "").trim();
  const bookType = String(form.get("bookType") ?? "").trim() as BookType;
  const stageId = String(form.get("stageId") ?? "").trim();
  const gradeId = String(form.get("gradeId") ?? "").trim();
  const subjectId = String(form.get("subjectId") ?? "").trim();

  if (title.length < 2) return fail("اكتب اسم الكتاب.", 400);
  if (publisher.length < 2) return fail("اكتب اسم الناشر.", 400);
  if (!BOOK_TYPES.includes(bookType)) return fail("نوع الكتاب لازم يكون شرح أو أسئلة.", 400);
  if (!stageId || !gradeId || !subjectId) return fail("اختار المرحلة والصف والمادة.", 400);

  const admin = createAdminClient();

  const [stageRow, gradeRow, subjectRow] = (await Promise.all([
    (admin.from("education_stages") as any).select("id, name").eq("id", stageId).maybeSingle(),
    (admin.from("education_grades") as any).select("id, name, stage_id").eq("id", gradeId).maybeSingle(),
    (admin.from("subjects") as any).select("id, name").eq("id", subjectId).maybeSingle(),
  ])) as { data: { id: string; name: string; stage_id?: string } | null }[];

  const stage = stageRow?.data;
  const grade = gradeRow?.data;
  const subject = subjectRow?.data;

  if (!stage) return fail("المرحلة مش معروفة.", 400);
  if (!grade) return fail("الصف مش معروف.", 400);
  if (grade.stage_id !== stageId) return fail("الصف ده مش تابع للمرحلة المختارة.", 400);
  if (!subject) return fail("المادة مش معروفة.", 400);

  const bookId = crypto.randomUUID();
  const safeName = (file.name || "book.pdf").replace(/[^\w.\-\u0600-\u06FF]+/g, "_").slice(-80);
  const storagePath = `${bookId}/${safeName || "book.pdf"}`;

  const upload = await admin.storage
    .from(EXTERNAL_BOOKS_BUCKET)
    .upload(storagePath, await file.arrayBuffer(), {
      contentType: "application/pdf",
      upsert: false,
    });

  if (upload.error) {
    return fail(`مقدرناش نخزّن الملف: ${upload.error.message}`, 500);
  }

  const { data, error } = await (admin.from("external_books") as any)
    .insert({
      id: bookId,
      title,
      publisher,
      book_type: bookType,
      stage_id: stageId,
      grade_id: gradeId,
      subject_id: subjectId,
      stage_label: stage.name,
      grade_label: grade.name,
      subject_label: subject.name,
      storage_path: storagePath,
      file_name: file.name || safeName,
      byte_size: file.size,
      status: "uploaded",
    })
    .select("id, title, status, storage_path")
    .single();

  if (error) {
    // الصف مش اتسجل: الملف اللي اترفع بيبقى يتيم، فبنشيله بنفس اللحظة.
    await admin.storage.from(EXTERNAL_BOOKS_BUCKET).remove([storagePath]);
    return fail(`مقدرناش نسجّل الكتاب: ${error.message}`, 500);
  }

  return NextResponse.json({ book: data }, { headers: HEADERS });
}
