import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import {
  chunkPages,
  indexBook,
  EXTERNAL_BOOKS_BUCKET,
  MAX_BOOK_PAGES,
  type PageText,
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

/** بيقرا نص كل صفحة من الملف نفسه. */
async function extractPages(bytes: Uint8Array): Promise<PageText[]> {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({
    data: bytes,
    useSystemFonts: false,
    isEvalSupported: false,
    useWorkerFetch: false,
    disableFontFace: true,
  }).promise;

  const pages: PageText[] = [];
  const total = Math.min(doc.numPages, MAX_BOOK_PAGES);
  for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items
      .map((item: any) => (typeof item.str === "string" ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    pages.push({ page: pageNumber, text });
    page.cleanup();
  }
  await doc.destroy();
  return pages;
}

/**
 * فهرسة كتاب مرفوع.
 *
 * النص بيتقرا من الملف اللي في المخزن، صفحة صفحة، وبيتقطع على حدود الصفحات
 * عشان المرجع يرجع يقول «الصفحة ٤٢» بدقة. لو الكتاب صور من غير طبقة نص،
 * الطلب بيرجع برسالة واضحة بدل ما يسجل كتاب فاضي.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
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
    .select("id, title, storage_path")
    .eq("id", id)
    .maybeSingle();
  if (!book) return fail("الكتاب مش موجود.", 404);

  const download = await admin.storage.from(EXTERNAL_BOOKS_BUCKET).download(book.storage_path);
  if (download.error || !download.data) {
    return fail(`مقدرناش نقرا الملف من المخزن: ${download.error?.message ?? "ملف مش موجود"}`, 500);
  }

  const bytes = new Uint8Array(await download.data.arrayBuffer());

  let pages: PageText[];
  try {
    pages = await extractPages(bytes);
  } catch (error) {
    await (admin.from("external_books") as any)
      .update({
        status: "failed",
        index_note: `قراءة الملف فشلت: ${error instanceof Error ? error.message : "خطأ غير معروف"}`,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    return fail("قراءة الملف فشلت. الملف ممكن يكون تالف أو محمي بكلمة سر.", 400);
  }

  const filled = pages.filter((page) => page.text.length >= 40);
  if (filled.length < Math.max(2, Math.floor(pages.length * 0.2))) {
    await (admin.from("external_books") as any)
      .update({
        status: "failed",
        index_note: "الملف صور من غير طبقة نص.",
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    return fail("الكتاب ده صور من غير طبقة نص، فمفيش نص يتفهرس. محتاج نسخة فيها نص.", 400);
  }

  const chunks = chunkPages(pages);
  if (chunks.length === 0) return fail("النص المستخرج قليل جدًا للفهرسة.", 400);

  const result = await indexBook(admin, id, chunks);
  if (!result.ok) return fail(`الفهرسة وقفت: ${result.error ?? "خطأ غير معروف"}`, 500);

  await (admin.from("external_books") as any)
    .update({ page_count: pages.length, updated_at: new Date().toISOString() })
    .eq("id", id);

  return NextResponse.json(
    { indexed: true, id, pages: pages.length, pages_with_text: filled.length, chunks: result.inserted },
    { headers: HEADERS }
  );
}
