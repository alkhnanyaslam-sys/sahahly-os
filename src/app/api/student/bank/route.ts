import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { isPrintable, type BankQuestion } from "@/lib/question-bank-paper";
import { bankRows, quizShaped, stringsOf, type BankRow } from "@/lib/student-bank";

export const runtime = "nodejs";

/**
 * «بنك الأسئلة» للطالب — قراءة سؤال واحد والكشف عنه بعد الاختيار.
 *
 * القاعدة اللي بتحكم الملف ده: **نفس شروط البوابة بالحرف**، وبتتنفّذ في
 * `lib/student-bank.ts` عشان شاشة الفصول والامتحان يستخدموا نفس الشرط.
 *
 * ومفيش إجابة في الرد: `GET` بيرجّع السؤال واختياراته بس. الكشف في `POST`
 * بعد ما الطالب يختار — نفس قاعدة شاشة الوزارة.
 *
 * ملاحظة (٢٢ ديسمبر): واجهة «بنك الأسئلة» مابقتش بتستخدم `GET` قبل بداية
 * الامتحان — بقى بياخد المادة ثم الفصول ثم الإعدادات ثم يبدأ. المسارين
 * موجودين للمراجعة والكشف بعد الاختيار، وكلاهما لسه بيمر على نفس البوابة.
 */

const listSchema = z.object({
  subject: z.string().trim().min(2).max(100),
  page: z.coerce.number().int().min(0).max(2000).default(0),
});

const PAGE_SIZE = 20;

const revealSchema = z.object({
  question_id: z.string().uuid(),
  choice_index: z.number().int().min(0).max(9),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = listSchema.safeParse({
    subject: url.searchParams.get("subject") ?? "",
    page: url.searchParams.get("page") ?? 0,
  });
  if (!parsed.success) return Response.json({ error: "اختار مادة الأول." }, { status: 400 });

  const rows = await bankRows(parsed.data.subject);
  const start = parsed.data.page * PAGE_SIZE;
  const pageRows = rows.slice(start, start + PAGE_SIZE);

  // الشكل جزء من السؤال: مساراته بتتوقّع هنا زي باقي شاشات الطالب.
  const admin = createAdminClient();
  const paths = new Set<string>();
  for (const row of pageRows) {
    for (const figure of Array.isArray(row.figures) ? (row.figures as { path?: string }[]) : []) {
      if (figure?.path) paths.add(figure.path);
    }
  }
  const signed = new Map<string, string>();
  if (paths.size > 0) {
    const { data: urls } = await admin.storage.from("question-figures").createSignedUrls([...paths], 14400);
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1`;
    for (const item of urls ?? []) {
      const raw = (item as { signedURL?: string; signedUrl?: string }).signedURL ?? item.signedUrl;
      if (item.path && raw) signed.set(item.path, raw.startsWith("http") ? raw : `${base}${raw}`);
    }
  }

  return Response.json({
    subject: parsed.data.subject,
    // العدد الكلي من عدّاد البوابة نفسه، مش من طول الصفحة.
    total: rows.length,
    page: parsed.data.page,
    page_size: PAGE_SIZE,
    has_more: start + PAGE_SIZE < rows.length,
    questions: pageRows.map((row) => ({
      id: row.id,
      question: row.question,
      options: stringsOf(row.options),
      options_latex: stringsOf(row.options_latex),
      figures: (Array.isArray(row.figures) ? (row.figures as { path?: string }[]) : [])
        .map((figure) => (figure?.path ? signed.get(figure.path) ?? null : null))
        .filter((value): value is string => Boolean(value))
        .map((value) => ({ url: value })),
    })),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = revealSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });

  const admin = createAdminClient();
  const { data } = await admin
    .from("question_bank")
    .select(
      "id, subject, language, question, options, options_latex, figures, has_figure, needs_figure, answer_status, model_answer, parts, answer_confirmed, row_state, correct_index, preferred, passage_id, source_book, explanation"
    )
    .eq("id", parsed.data.question_id)
    .maybeSingle();

  const row = data as unknown as (BankRow & { explanation: string | null }) | null;
  // الكشف ممنوع على صف مش من البوابة: لو مش ظاهر للطالب، إجابته مش من حقه.
  if (!row || !quizShaped(row) || !isPrintable(row as unknown as BankQuestion, true).ok) {
    return Response.json({ error: "السؤال ده مش متاح." }, { status: 404 });
  }

  return Response.json({
    id: row.id,
    chosen_index: parsed.data.choice_index,
    correct_index: row.correct_index,
    explanation: row.explanation ?? null,
  });
}
