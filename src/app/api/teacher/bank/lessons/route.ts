import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import {
  hiddenSourceBooks,
  inList,
  regularStudentSourceFilter,
  studentSourceGate,
} from "@/lib/source-books";
import { canonicalSubject } from "@/config/subjects";
import { gradeScopeOrFilters } from "@/lib/question-grade-core";
import { contentLanguageOf } from "@/lib/question-language-core";

export const runtime = "nodejs";

/**
 * مفاتيح الدروس لمادة واحدة، بعدّد الأسئلة القابلة للطباعة في كل درس.
 *
 * الورقة كانت بتاخد مفتاح الدرس في خانة نص حر، يعني المدرس لازم يحفظ المفتاح
 * بالحرف أو يبني ورقة للمادة كلها. المسار ده بيرجّع المفاتيح الموجودة فعلًا
 * بنفس شروط الورقة، فالخانة بقت قائمة تختار منها، والافتراضي يفضل المادة كلها.
 *
 * الشرط هنا مطابق لشرط readPool في مسار الورقة: نفس الحالات القابلة للطباعة،
 * ونفس استبعاد الصفوف اللي مستنية شكل، عشان القايمة متوعدش بدروس الورقة
 * مش هتلاقي فيها ولا سؤال.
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
  if (subject.length < 2) {
    return Response.json({ error: "اختار مادة الأول." }, { status: 400 });
  }

  const admin = createAdminClient();
  // وضع المولّد: الجزئيات من مادة المدرس بس، وبنفس نطاق الصف/النظام/
  // الشعبة وبوابة المصدر الموثّق، عشان القايمة ما توعدش بجزئية
  // المولّد هيرفضها بعدين.
  const generatorMode = url.searchParams.get("generator_mode") === "1";
  let generatorFilters: string[] = [];
  if (generatorMode) {
    const { data: teacher } = await admin
      .from("teachers")
      .select("subject")
      .eq("id", auth.teacherId ?? auth.userId)
      .maybeSingle();
    if (canonicalSubject(String(teacher?.subject ?? "")) !== canonicalSubject(subject)) {
      return Response.json({ error: "المولّد بيشتغل على مادة المدرس بس." }, { status: 403 });
    }
    const gradeParam = Number(url.searchParams.get("grade") ?? "");
    generatorFilters = gradeScopeOrFilters({
      grade: gradeParam >= 1 && gradeParam <= 3 ? gradeParam : 3,
      system: url.searchParams.get("system") === "baccalaureate" ? "baccalaureate" : "general",
      track: url.searchParams.get("track")?.trim() || null,
    });
  }
  // نفس بوابة التصفح والورقة: كتاب مقفول serving ما يظهرش حتى بعدّاده
  // واسمه هنا. فشل قراءة البوابة بيقفل (fail-closed).
  let hidden: string[];
  try {
    hidden = await hiddenSourceBooks(admin);
  } catch {
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 503 });
  }
  let query = admin
    .from("question_bank")
    .select("lesson_key, source_book")
    .eq("subject", subject)
    .in("answer_status", ["official", "derived", "published_third_party"])
    .or("model_answer.not.is.null,parts.not.is.null")
    .or("needs_figure.is.null,needs_figure.eq.false")
    .eq("figure_quarantined", false)
    .not("key_multi", "is", true)
    .or("row_state.is.null,row_state.neq.rejected")
    .or("preferred.is.null,preferred.eq.true")
    .or(hidden.length > 0 ? `source_book.is.null,source_book.not.in.${inList(hidden)}` : "source_book.not.is.null,source_book.is.null")
    .not("lesson_key", "is", null);
  if (generatorMode) {
    for (const filter of generatorFilters) query = query.or(filter);
    query = query
      .eq("language", contentLanguageOf(subject))
      .or(regularStudentSourceFilter(await studentSourceGate(admin)));
  }
  const { data, error } = await query.limit(20000);

  if (error) {
    return Response.json({ error: "مقدرناش نجيب الدروس دلوقتي." }, { status: 500 });
  }

  // التجميع بالكتاب والمفتاح مع بعض، مش بالمفتاح لوحده: كتابين مختلفين
  // بيستخدموا نفس المفتاح (refbio-2027:CT1 في المرجع وفي المرجع أحياء 2027)
  // فكانوا بيتجمّعوا في بند واحد بعدد مجموع، والمدرس يبني ورقة على درس نصّه
  // من كتاب تاني. اسم الكتاب بقى جزء من البند اللي بيتعرض.
  const counts = new Map<string, { key: string; source_book: string | null; count: number }>();
  for (const row of (data ?? []) as { lesson_key: string | null; source_book: string | null }[]) {
    const key = (row.lesson_key ?? "").trim();
    if (!key) continue;
    const book = (row.source_book ?? "").trim() || null;
    const composite = `${book ?? ""}\u0000${key}`;
    const current = counts.get(composite);
    if (current) current.count += 1;
    else counts.set(composite, { key, source_book: book, count: 1 });
  }

  const lessons = [...counts.values()]
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key) || (a.source_book ?? "").localeCompare(b.source_book ?? ""));

  return Response.json({ subject, lessons });
}
