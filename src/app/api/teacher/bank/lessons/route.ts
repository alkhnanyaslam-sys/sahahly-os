import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";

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
  const { data, error } = await admin
    .from("question_bank")
    .select("lesson_key")
    .eq("subject", subject)
    .in("answer_status", ["official", "derived", "published_third_party"])
    .or("model_answer.not.is.null,parts.not.is.null")
    .or("needs_figure.is.null,needs_figure.eq.false")
    .eq("figure_quarantined", false)
    .not("key_multi", "is", true)
    .or("row_state.is.null,row_state.neq.rejected")
    .or("preferred.is.null,preferred.eq.true")
    .not("lesson_key", "is", null)
    .limit(20000);

  if (error) {
    return Response.json({ error: "مقدرناش نجيب الدروس دلوقتي." }, { status: 500 });
  }

  const counts = new Map<string, number>();
  for (const row of (data ?? []) as { lesson_key: string | null }[]) {
    const key = (row.lesson_key ?? "").trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const lessons = [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

  return Response.json({ subject, lessons });
}
