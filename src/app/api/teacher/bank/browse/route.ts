import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { hiddenSourceBooks, inList } from "@/lib/source-books";

export const runtime = "nodejs";

/**
 * بنك الأسئلة: قراءة بس.
 *
 * قرار المالك (20 ديسمبر، 3:46 ص): المدرس بيختار، والمنصة بتجيب. مش بيكتب
 * سؤال. فالصفحة دي بتوريه اللي في البنك بنفس فلاتر الورقة، ومفيش فيها
 * إدخال. الصفوف اللي من غير إجابة مش بتظهر هنا خالص: مش منشورة للمدرس.
 */
export async function GET(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("exam_generator.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }
  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى." }, { status: 403 });
  }

  const url = new URL(request.url);
  const subject = (url.searchParams.get("subject") ?? "").trim();
  const stage = (url.searchParams.get("stage") ?? "").trim();
  const lessonKey = (url.searchParams.get("lesson_key") ?? "").trim();
  const format = (url.searchParams.get("format") ?? "").trim();
  const officialOnly = url.searchParams.get("official_only") === "1";
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const limit = Math.min(100, Math.max(10, Number(url.searchParams.get("limit") ?? 30) || 30));
  const offset = Math.min(100_000, Math.max(0, Math.floor(Number(url.searchParams.get("offset") ?? 0) || 0)));

  const admin = createAdminClient();
  // نفس بوابات الورقة: كتاب مقفول serving أو صف محجوب/مرفوض/محجور الشكل
  // ما يظهرش للمدرس على إنه جاهز. فشل قراءة البوابة بيقفل (fail-closed).
  let hidden: string[];
  try {
    hidden = await hiddenSourceBooks(admin);
  } catch {
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 503 });
  }
  let query = admin
    .from("question_bank")
    .select(
      "id, subject, stage, lesson_key, format, question, marks, answer_status, source, source_page, options, has_figure, figures, language, check_status, cross_confirmed_by, check_note, needs_figure",
      { count: "exact" }
    )
    .not("model_answer", "is", null)
    .or("row_state.is.null,row_state.eq.ready")
    .eq("figure_quarantined", false)
    .or("preferred.is.null,preferred.eq.true")
    .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
    .or("answer_confirmed.is.null,answer_confirmed.eq.true")
    .not("key_multi", "is", true)
    .or(hidden.length > 0 ? `source_book.is.null,source_book.not.in.${inList(hidden)}` : "source_book.not.is.null,source_book.is.null")
    .order("id", { ascending: true })
    .range(offset, offset + limit - 1);

  // المنشور العام + أسئلة المدرس نفسه المحجوزة للمراجعة (له وحده).
  query = officialOnly
    ? query.eq("answer_status", "official")
    : query.or(
        `answer_status.in.(official,derived,published_third_party),and(answer_status.eq.held,source.eq.teacher_entry,updated_by.eq.teacher:${auth.userId})`
      );
  if (subject) query = query.eq("subject", subject);
  if (stage) query = query.eq("stage", stage);
  if (lessonKey) query = query.eq("lesson_key", lessonKey);
  if (format) query = query.eq("format", format);
  if (search) {
    // بحث نصي في السؤال؛ رموز PostgREST/ILIKE بتتهرّب عشان البحث ما يتحولش لفلتر.
    const escaped = search.replace(/[%_\\]/g, "\\$&");
    query = query.ilike("question", `%${escaped}%`);
  }

  const { data, error, count } = await query;
  if (error) {
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 500 });
  }

  const raw = (data ?? []) as unknown as Record<string, unknown>[];
  const rows = raw.map((r) => {
    const options = Array.isArray(r.options) ? (r.options as unknown[]) : [];
    return {
      id: r.id,
      subject: r.subject,
      stage: r.stage,
      lesson_key: r.lesson_key,
      format: r.format,
      question: r.question,
      marks: r.marks,
      answer_status: r.answer_status,
      source: r.source,
      source_page: r.source_page,
      options_count: options.length,
      language: (r.language as string | null) ?? null,
      check_status: (r.check_status as string | null) ?? null,
      check_note: (r.check_note as string | null) ?? null,
      cross_confirmed: typeof r.cross_confirmed_by === "string" && r.cross_confirmed_by.trim().length > 0,
      needs_figure: r.needs_figure === true,
      has_figure: r.has_figure === true,
      figures_count: Array.isArray(r.figures) ? (r.figures as unknown[]).length : 0,
    };
  });

  return Response.json({ ok: true, total: count ?? rows.length, offset, limit, has_more: offset + rows.length < (count ?? rows.length), rows });
}
