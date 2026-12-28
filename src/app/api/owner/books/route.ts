import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope, type AdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import {
  BOOK_TYPES,
  ORIGIN_TYPES,
  EXTERNAL_BOOKS_BUCKET,
  MAX_BOOK_BYTES,
  detectBookTags,
  extractPdfPages,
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

async function requireOwner(scope: AdminScope) {
  try {
    await requireApiAdminScope(scope);
    return null;
  } catch (error) {
    if (error instanceof ApiAuthError) return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
    return fail("غير مصرح بتنفيذ هذا الإجراء.", 403);
  }
}

/** قايمة الكتب الخارجية للمالك. */
export async function GET() {
  const denied = await requireOwner("books.view");
  if (denied) return denied;

  const admin = createAdminClient();
  const { data, error, count } = await (admin.from("external_books") as any)
    .select(
      "id, title, publisher, book_type, stage_id, grade_id, subject_id, stage_label, grade_label, subject_label, file_name, byte_size, page_count, chunk_count, status, index_note, created_at, origin_type, origin_note, active",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) return fail("مقدرناش نقرا قايمة الكتب.", 500);

  const books = data ?? [];
  const indexed = books.filter((book: any) => book.status === "indexed").length;
  const chunks = books.reduce((sum: number, book: any) => sum + (book.chunk_count ?? 0), 0);
  // الأعداد دي على المعروض بس؛ لو الكتب أكتر من حد العرض بنقول كده صراحة
  // بدل ما الرقم يبان إنه الإجمالي وهو مقتطع.
  const total = typeof count === "number" ? count : books.length;
  return NextResponse.json(
    { books, indexed, chunks, total, truncated: total > books.length },
    { headers: HEADERS }
  );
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
  const denied = await requireOwner("books.manage");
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
  const originType = String(form.get("originType") ?? "").trim();
  const originNote = String(form.get("originNote") ?? "").trim();

  if (bookType && !BOOK_TYPES.includes(bookType)) {
    return fail("نوع الكتاب لازم يكون شرح أو أسئلة.", 400);
  }

  const admin = createAdminClient();
  const bytes = new Uint8Array(await file.arrayBuffer());

  // المالك مش مطالب يتصنّف: بنقرا أول صفحات الكتاب وبنحدد المادة والصف
  // والناشر ونوع الكتاب، وبنحفظ اللي اتحدد بثقتة عشان يتصحح بضغطة.
  const needsDetection = !stageId || !gradeId || !subjectId || publisher.length < 2;
  let detection = null;
  let pages: { page: number; text: string }[] = [];
  if (needsDetection) {
    try {
      pages = await extractPdfPages(bytes, 3);
      detection = await detectBookTags(admin, pages);
    } catch {
      detection = null;
    }
  }

  const finalStageId = stageId || detection?.stage_id || "";
  const finalGradeId = gradeId || detection?.grade_id || "";
  const finalSubjectId = subjectId || detection?.subject_id || "";
  const finalPublisher = publisher.length >= 2 ? publisher : (detection?.publisher ?? "");
  const finalType = (bookType || detection?.book_type || "") as BookType;
  const finalTitle =
    title.length >= 2
      ? title
      : (pages[0]?.text ?? "").split(/[\n|]/)[0]?.trim().slice(0, 80) || file.name.replace(/\.pdf$/i, "");

  if (!finalStageId || !finalGradeId || !finalSubjectId) {
    return fail(
      "مقدرناش نحدد المادة والصف من الملف. اختارهم من القوايم وسجّل الكتاب، أو ارفع نسخة فيها نص واضح في أول صفحة.",
      400
    );
  }
  if (!BOOK_TYPES.includes(finalType)) {
    return fail("مقدرناش نحدد نوع الكتاب. اختار شرح أو أسئلة.", 400);
  }
  if (!finalPublisher) return fail("مقدرناش نحدد الناشر. اكتب اسمه.", 400);
  if (!finalTitle) return fail("مقدرناش نحدد اسم الكتاب. اكتبه.", 400);

  const [stageRow, gradeRow, subjectRow] = (await Promise.all([
    (admin.from("education_stages") as any).select("id, name").eq("id", finalStageId).maybeSingle(),
    (admin.from("education_grades") as any).select("id, name, stage_id").eq("id", finalGradeId).maybeSingle(),
    (admin.from("subjects") as any).select("id, name").eq("id", finalSubjectId).maybeSingle(),
  ])) as { data: { id: string; name: string; stage_id?: string } | null }[];

  const stage = stageRow?.data;
  const grade = gradeRow?.data;
  const subject = subjectRow?.data;

  if (!stage) return fail("المرحلة مش معروفة.", 400);
  if (!grade) return fail("الصف مش معروف.", 400);
  if (grade.stage_id !== finalStageId) return fail("الصف ده مش تابع للمرحلة المختارة.", 400);
  if (!subject) return fail("المادة مش معروفة.", 400);

  const bookId = crypto.randomUUID();
  // اسم التخزين ثابت من السيرفر: اسم ملف العميل (بامتداده) ما بيتحفظش
  // كمسار، فمفيش امتداد تنفيذي/مزدوج يوصل للتخزين أصلًا.
  const safeName = "book.pdf";
  const storagePath = `${bookId}/${safeName}`;

  const upload = await admin.storage
    .from(EXTERNAL_BOOKS_BUCKET)
    .upload(storagePath, bytes, {
      contentType: "application/pdf",
      upsert: false,
    });

  if (upload.error) {
    return fail(`مقدرناش نخزّن الملف: ${upload.error.message}`, 500);
  }

  const { data, error } = await (admin.from("external_books") as any)
    .insert({
      id: bookId,
      title: finalTitle,
      publisher: finalPublisher,
      book_type: finalType,
      stage_id: finalStageId,
      grade_id: finalGradeId,
      subject_id: finalSubjectId,
      stage_label: stage.name,
      grade_label: grade.name,
      subject_label: subject.name,
      storage_path: storagePath,
      file_name: file.name || safeName,
      byte_size: file.size,
      status: "uploaded",
      detection,
      // المصدر لازم يتسجل قبل التفعيل: من غير مصدر الكتاب بيفضل مفهرس
      // بس مش بيفيد أي توليد. الافتراضي «مش مفعّل».
      origin_type: (ORIGIN_TYPES as readonly string[]).includes(originType) ? originType : null,
      origin_note: originNote.length > 0 ? originNote.slice(0, 300) : null,
      active: (ORIGIN_TYPES as readonly string[]).includes(originType) && originNote.length > 0,
    })
    .select("id, title, status, storage_path")
    .single();

  if (error) {
    // الصف مش اتسجل: الملف اللي اترفع بيبقى يتيم، فبنشيله بنفس اللحظة.
    await admin.storage.from(EXTERNAL_BOOKS_BUCKET).remove([storagePath]);
    return fail(`مقدرناش نسجّل الكتاب: ${error.message}`, 500);
  }

  return NextResponse.json({ book: data, detection }, { headers: HEADERS });
}
