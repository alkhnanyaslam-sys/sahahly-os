import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";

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
  const limit = Math.min(100, Math.max(10, Number(url.searchParams.get("limit") ?? 30) || 30));
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);

  const admin = createAdminClient();
  let query = admin
    .from("question_bank")
    .select(
      "id, subject, stage, lesson_key, format, question, marks, answer_status, source, source_page, options, has_figure, figures, language, check_status, cross_confirmed_by, check_note, needs_figure",
      { count: "exact" }
    )
    .not("model_answer", "is", null)
    .order("id", { ascending: true })
    .range(offset, offset + limit - 1);

  query = officialOnly
    ? query.eq("answer_status", "official")
    : query.in("answer_status", ["official", "derived", "published_third_party"]);
  if (subject) query = query.eq("subject", subject);
  if (stage) query = query.eq("stage", stage);
  if (lessonKey) query = query.eq("lesson_key", lessonKey);
  if (format) query = query.eq("format", format);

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

  return Response.json({ ok: true, total: count ?? rows.length, rows });
}
