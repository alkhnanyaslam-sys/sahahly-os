import { z } from "zod";
import { bankRows } from "@/lib/student-bank";
import { lessonLabel } from "@/lib/lesson-label";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";

export const runtime = "nodejs";

/**
 * فصول/دروس المادة في بنك الأسئلة — الخطوة اللي بين المادة والامتحان.
 *
 * العدّاد هنا مش عدد صفوف البنك: `bankRows` هي نفسها اللي بتغذّي التصفّح
 * والكويز، فالفصل اللي بيقول «٢٠ سؤال» هو نفسه اللي الكويز بيسحب منه ٢٠.
 * العدد الكدّاب أسوأ من عدم وجود رقم.
 *
 * والمفتاح الخام (`refbio-2027:L8`) مابيتعرضش للطالب: `lessonLabel` بتحوّله
 * لـ«الفصل ٥ — الدرس ٣»، واللي مش مفهوم بيفضل زي ما هو بدل ما يتألّف.
 */

const querySchema = z.object({
  subject: z.string().trim().min(2).max(100),
});

export async function GET(request: Request) {
  try {
    await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({ subject: url.searchParams.get("subject") ?? "" });
  if (!parsed.success) {
    return Response.json({ error: "اختار مادة الأول." }, { status: 400 });
  }

  const rows = await bankRows(parsed.data.subject);

  const counts = new Map<string, number>();
  let general = 0;
  for (const row of rows) {
    const key = (row.lesson_key ?? "").trim();
    if (!key) {
      general += 1;
      continue;
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const lessons = [...counts.entries()]
    .map(([key, count]) => ({ key, label: lessonLabel(key) ?? key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, "ar"));

  return Response.json({
    subject: parsed.data.subject,
    total: rows.length,
    // صفوف بلا درس مسجّل: بتتحسب في «المنهج كامل» بس، ومش بتعمل فصل باسم وهمي.
    unassigned: general,
    lessons,
  });
}
