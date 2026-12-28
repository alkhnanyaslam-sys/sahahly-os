import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { coachReply } from "@/lib/gemini";
import { allowRequest } from "@/lib/rate-limit";
import { consumePlanQuota } from "@/lib/plan-usage";
import { studentPlanFor } from "@/lib/student-plan";
import { resolveCorrectIndex } from "@/lib/answer-index";
import {
  FLAG_LABELS,
  coachSystemPrompt,
  openingInstruction,
  type CoachItem,
} from "@/lib/prompts/coach";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * المدرّس اللي بيقعد مع الطالب بعد الكويز.
 *
 * طلب صاحب المنصة (21 ديسمبر): التحليل بييجي للطالب من نفسه أول ما يفتح، وبعدها
 * بيسأل عن أي سؤال. وتعديله 02:02: المدرّس بيشرح من معرفته الكاملة، إلا «إيه
 * الإجابة الصح على السؤال ده» فبتتقرأ من الصف المخزّن وبتغلب أي رأي تاني.
 *
 * حاجة مهمة عن مصدر الإجابة: الإجابة مش في quiz_sessions.questions. الجلسة
 * بتخزّن الأسئلة اللي الطالب بيشوفها بس (من غير الإجابة)، والإجابة في
 * quiz_answer_keys. أول نسخة من المسار ده كانت بتقرأ correct_index من
 * session.questions، يعني كل سؤال كان بيوصل للمدرّس «إجابته مش محسومة» - والغلط
 * ده مش بيبان في الشكل، بيبان في إن المدرس بيسيب التصحيح كله.
 */

const bodySchema = z.object({
  question: z.string().trim().max(600).optional(),
  itemNumber: z.number().int().min(1).max(200).optional(),
});

interface SessionQuestion {
  id: number;
  question: string;
  options?: string[];
  format?: string;
}

interface AnswerKeyItem {
  id: number;
  format?: string;
  correct_index: number | null;
  model_answer?: string | null;
  answer_status?: string | null;
  bank_row_id?: string | null;
  /** الأحرف المقبولة في صف اختياراته متطابقة نصًا. */
  accepted_indices?: number[] | null;
}

interface BankRow {
  id: string;
  check_status?: string | null;
  row_state?: string | null;
  check_note?: string | null;
  answer_status?: string | null;
}

/**
 * قيم متتنقلش للطالب. كلها بتقول إن فيه عيب في المصدر أو في نقل الإجابة،
 * وده كلام للمدرّس في شاشة البنك مش للطالب اللي بياخد درجة على السؤال.
 * الطالب لما يقرا «مفتاح الإجابة فيه عيب» بيسأل: يعني درجتي غلط؟ ومش هيلاقي جواب،
 * والإجابة اللي عندنا مثبتة أصلاً. فبتتقفل هنا وبتفضل ظاهرة للمدرّس.
 */
const HIDDEN_FROM_STUDENT = new Set([
  "verified_key_defective",
  "item_defect",
  "option_order_differs_between_printings",
  "unverified_source",
  "held",
]);

/** الوسوم اللي بتتقال للطالب: عيب مؤكد، أو سؤال مش بيخدم. */
function flagsOf(row: BankRow | undefined): string[] {
  if (!row) return [];
  const labels: string[] = [];
  for (const raw of [row.check_status, row.row_state]) {
    if (!raw || HIDDEN_FROM_STUDENT.has(raw)) continue;
    const label = FLAG_LABELS[raw];
    if (label && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return Response.json({ error: "البيانات مش مظبوطة." }, { status: 400 });
  }

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });

  const admin = createAdminClient();
  const { data: session, error } = await admin
    .from("quiz_sessions")
    .select("id, user_id, subject, status, questions, answers")
    .eq("id", id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (error) return Response.json({ error: "مقدرناش نقرا الكويز دلوقتي." }, { status: 500 });
  if (!session) return Response.json({ error: "الكويز ده مش موجود." }, { status: 404 });
  // بوابة حتمية قبل أي نداء موديل: برومبت المدرّس فيه مفتاح الإجابة كاملًا،
  // ففتحه قبل التسليم بيكشف الإجابات للطالب وهو لسه بيحل (نفس بوابة التقييم الذاتي).
  if (session.status !== "submitted" && session.status !== "expired") {
    return Response.json({ error: "سلّم الكويز الأول وبعدين اسأل المدرّس." }, { status: 409 });
  }
  if (!(await allowRequest("student-coach-minute", student.userId, 60, 12))) {
    return Response.json({ error: "رسائل كتير في وقت قصير. استنى دقيقة وجرّب تاني." }, { status: 429 });
  }
  // مدرب الكويز من رصيد مساعد المذاكرة نفسه حسب الباقة.
  const plan = await studentPlanFor(student.userId);
  const quota = await consumePlanQuota({
    service: "student-assistant",
    subjectId: student.userId,
    perDay: plan.limits.assistantPerDay,
    perMonth: plan.limits.assistantPerMonth,
    label: "مساعد المذاكرة",
    planLabel: plan.label,
  });
  if (!quota.allowed) {
    return Response.json({ error: quota.error }, { status: 429 });
  }

  const { data: keyRow } = await admin
    .from("quiz_answer_keys")
    .select("answer_key")
    .eq("session_id", id)
    .maybeSingle();

  const keyById = new Map<number, AnswerKeyItem>();
  for (const item of ((keyRow?.answer_key ?? []) as AnswerKeyItem[])) {
    if (typeof item?.id === "number") keyById.set(item.id, item);
  }

  // صفوف البنك اللي الكويز اتولّد منها: منها بنقرا الوسوم وحالة الإجابة النهارده.
  const bankIds = [...new Set(
    [...keyById.values()].map((k) => k.bank_row_id).filter((v): v is string => typeof v === "string")
  )];
  const bankById = new Map<string, BankRow>();
  if (bankIds.length > 0) {
    const { data: rows } = await admin
      .from("question_bank")
      .select("id, check_status, row_state, check_note, answer_status")
      .in("id", bankIds);
    for (const row of ((rows ?? []) as BankRow[])) bankById.set(row.id, row);
  }

  const questions = (session.questions ?? []) as SessionQuestion[];
  const answers = (session.answers ?? {}) as Record<string, number | string>;

  const items: CoachItem[] = questions.map((q, index) => {
    const key = keyById.get(q.id);
    const bank = key?.bank_row_id ? bankById.get(key.bank_row_id) : undefined;
    const note = typeof bank?.check_note === "string" ? bank.check_note.trim() : "";
    return {
      id: String(q.id),
      number: index + 1,
      question: q.question,
      options: Array.isArray(q.options) ? q.options : [],
      // نفس الدالة اللي التصحيح بيستخدمها: لو المدرّس قرا الرقم المخزّن وحده
      // هيناقض التصحيح على صف مصفوفته متبدّلة.
      correct_index: resolveCorrectIndex({
        options: Array.isArray(q.options) ? q.options : [],
        answerText: key?.model_answer ?? "",
        stored: typeof key?.correct_index === "number" ? key.correct_index : null,
        acceptedIndices: key?.accepted_indices ?? null,
      }).index,
      chosen: answers[String(q.id)] ?? null,
      format: key?.format ?? q.format ?? "mcq",
      answer_status: key?.answer_status ?? null,
      answer_status_now: bank?.answer_status ?? null,
      flags: flagsOf(bank),
      flag_note: note ? note.slice(0, 300) : null,
    };
  });

  if (items.length === 0) { await quota.refund(); return Response.json({ error: "الكويز ده مفيهوش أسئلة." }, { status: 400 }); }

  const target = parsed.data.itemNumber ? items.find((i) => i.number === parsed.data.itemNumber) : undefined;
  const asked = [
    target ? `الطالب واقف على سؤال ${target.number}: ${target.question}` : "",
    parsed.data.question ?? "",
  ]
    .filter(Boolean)
    .join("\n");

  const subject = session.subject ?? "";
  const system = coachSystemPrompt({ subject, items });
  const instruction = asked || openingInstruction({ subject, items });

  try {
    const text = await coachReply({ prompt: `${system}\n\n---\n${instruction}` });
    if (!text) { await quota.refund(); return Response.json({ error: "المدرّس مقدرش يكتب دلوقتي." }, { status: 502 }); }
    return Response.json({ reply: text, opening: !asked });
  } catch {
    await quota.refund();
    return Response.json({ error: "المدرّس مش متاح دلوقتي. جرّب تاني بعد شوية." }, { status: 502 });
  }
}
