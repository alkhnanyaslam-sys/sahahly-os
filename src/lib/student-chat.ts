import { createAdminClient } from "@/lib/supabase/server";
import { canReadBooks } from "@/lib/books-gate";
import {
  inList,
  regularStudentSourceFilter,
  sourceAllowedForStudent,
  studentSourceGate,
} from "@/lib/source-books";
import { PRINTABLE_ANSWER_STATUSES, contentLanguageOf } from "@/lib/student-track";
import { personalizationFor, type Personalization } from "@/lib/student-personalization";
import { isPrintable, type BankQuestion } from "@/lib/question-bank-paper";
import { coachReply } from "@/lib/gemini";
import {
  buildSimplifyPrompt,
  chatKeywords,
  composeNotFoundReply,
  composeStoredReply,
  detectSubjectMention,
  escapeIlikeKeyword,
  isReliableMatch,
  matchesActiveQuestion,
  asksActiveExamAnswer,
  scoreChatRow,
  storedAnswerText,
  validateModelReply,
  type ChatBankRow,
} from "@/lib/student-chat-core";

/**
 * مساعد مذاكرة الطالب — استرجاع أولًا من بنك الأسئلة المتحقق.
 *
 * بوابات الخدمة نفسها اللي البنك والكويز بيعدّوا عليها، بالحرف:
 * - تخصيص موحد: مواد صف/شعبة الطالب بس (`student-personalization`).
 * - بوابة مصدر: التجاري غير الموثّق محجوب عن الطالب العادي
 *   (`BOOKS_GATE=owner` زي ما هي؛ `source-books` هو الحكم)، و
 *   `serving=false` مقفول على الكل. فشل قراءة البوابة = قفل (503).
 * - حالة إجابة قابلة للخدمة + `isPrintable` على الصف الراجع.
 * - أسئلة الشكل/القطعة بره الشات النصي: سؤال محتاج رسم ما يتشرحش
 *   من غير رسمه، فبيستبعد بدل ما يتقدّم ناقص.
 * - اختبار جارٍ: لو الرسالة بتطابق سؤال بيتحل دلوقتي، مفيش كشف إجابة.
 *
 * حمل القاعدة: استعلام واحد محدود (40 صف) بكلمات مفتاحية على مواد
 * الطالب بس، بمهلة 8 ثوانٍ — مفيش مسح بنك كامل في كل رسالة.
 * مفيش سجل محادثات مخزّن: نص رسالة الطالب ما بيتسجلش في أي جدول،
 * واللوج أرقام تشغيلية بس.
 */

export type ChatOutcome =
  | "grounded"
  | "not_found"
  | "active_quiz"
  | "out_of_track"
  | "profile_incomplete";

export interface ChatResult {
  outcome: ChatOutcome;
  reply: string;
  grounded: boolean;
  /** النموذج بسّط الشرح المسترجع وعدّى التحقق، ولا الرد مخزّن بس. */
  simplified: boolean;
  source: { subject: string; topic: string | null } | null;
  subjects: string[];
}

const RETRIEVE_LIMIT = 40;
const QUERY_TIMEOUT_MS = 8000;

interface FullRow extends ChatBankRow {
  format: string | null;
  language: string | null;
  answer_status: string;
  answer_confirmed: boolean | null;
  row_state: string | null;
  has_figure: boolean | null;
  needs_figure: boolean | null;
  preferred: boolean | null;
  passage_id: string | null;
  parts: unknown;
}

/** أسئلة اختبار الطالب الجاري دلوقتي (كويز المنصة)، لحارس كشف الإجابة. */
async function activeQuizQuestions(userId: string): Promise<string[]> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("quiz_sessions")
      .select("questions, started_at, time_limit_minutes")
      .eq("user_id", userId)
      .eq("status", "in_progress")
      .not("started_at", "is", null)
      .order("started_at", { ascending: false })
      .limit(3)
      .abortSignal(AbortSignal.timeout(4000));
    if (error || !data) return [];
    const now = Date.now();
    const questions: string[] = [];
    for (const session of data as {
      questions: unknown;
      started_at: string | null;
      time_limit_minutes: number | null;
    }[]) {
      // جلسة عدّى وقتها بكتير ولسه in_progress (طالب سابها): مش اختبار
      // جارٍ فعليًا، فما تحجبش الشرح للأبد. هامش ساعة فوق الحد.
      if (session.started_at && session.time_limit_minutes) {
        const deadline =
          new Date(session.started_at).getTime() +
          (session.time_limit_minutes + 60) * 60_000;
        if (now > deadline) continue;
      }
      if (Array.isArray(session.questions)) {
        for (const item of session.questions as { question?: unknown }[]) {
          if (typeof item?.question === "string") questions.push(item.question);
        }
      }
    }
    return questions;
  } catch {
    // فشل قراءة الجلسات ما يفتحش باب كشف: بنكمّل من غير حارس المطابقة
    // بس حارس «طلب إجابة الامتحان» الصريح شغال في المستدعي دايمًا.
    return [];
  }
}

async function retrieve(
  message: string,
  subjects: string[],
  gateOpen: boolean
): Promise<FullRow[]> {
  const keywords = chatKeywords(message, 6)
    .map(escapeIlikeKeyword)
    .filter((k) => k.length >= 3)
    .slice(0, 4);
  if (keywords.length === 0 || subjects.length === 0) return [];

  const admin = createAdminClient();
  const gate = await studentSourceGate(admin); // بيرمي عند الفشل = قفل

  const orParts: string[] = [];
  for (const keyword of keywords) {
    orParts.push(`question.ilike.%${keyword}%`);
    orParts.push(`topic.ilike.%${keyword}%`);
  }

  let query = admin
    .from("question_bank")
    .select(
      "id, subject, topic, format, language, question, options, correct_index, model_answer, explanation, source_book, answer_status, answer_confirmed, row_state, has_figure, needs_figure, preferred, passage_id, parts"
    )
    .in("subject", subjects)
    .in("answer_status", PRINTABLE_ANSWER_STATUSES as unknown as string[])
    .or("needs_figure.is.null,needs_figure.eq.false")
    .or("has_figure.is.null,has_figure.eq.false")
    .eq("figure_quarantined", false)
    .not("key_multi", "is", true)
    .or("preferred.is.null,preferred.eq.true")
    .or(
      gate.hidden.length > 0
        ? `source_book.is.null,source_book.not.in.${inList(gate.hidden)}`
        : "source_book.not.is.null,source_book.is.null"
    );
  if (!gateOpen) query = query.or(regularStudentSourceFilter(gate));

  const { data, error } = await query
    .or(orParts.join(","))
    .limit(RETRIEVE_LIMIT)
    .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
  if (error || !data) {
    throw new Error("student chat: retrieval query failed", { cause: error ?? undefined });
  }

  return (data as unknown as FullRow[]).filter((row) => {
    if (!row.subject || !subjects.includes(row.subject)) return false;
    if (!sourceAllowedForStudent(row.source_book, gate, gateOpen)) return false;
    if (row.language && row.language !== contentLanguageOf(row.subject)) return false;
    if (!storedAnswerText(row)) return false;
    return isPrintable(
      { ...row, figures: [], format: row.format ?? "mcq" } as unknown as BankQuestion,
      true
    ).ok;
  });
}

/** تبسيط اختياري بالنموذج الموجود أصلًا في الإنتاج، من المسترجع فقط. */
async function simplify(row: ChatBankRow, message: string): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const text = await Promise.race([
      coachReply({ prompt: buildSimplifyPrompt(row, message), feature: "student-chat" }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("simplify timeout")), 12000)
      ),
    ]);
    return validateModelReply(text, row);
  } catch {
    return null; // النموذج وقع/اتأخر: المخزّن بيكفي، الشات ما يقعش معاه.
  }
}

export async function answerStudentChat(input: {
  userId: string;
  email: string | null;
  message: string;
  subject?: string | null;
}): Promise<ChatResult> {
  const personalization: Personalization = await personalizationFor(input.userId);
  const subjects = personalization.subjects.map((s) => s.name);

  if (!personalization.complete) {
    return {
      outcome: "profile_incomplete",
      reply: "كمّل بياناتك الدراسية الأول (الصف والشعبة) عشان أجاوبك من موادك بس.",
      grounded: false,
      simplified: false,
      source: null,
      subjects,
    };
  }

  // مادة مختارة صراحة أو مذكورة في الرسالة: لازم تكون من مواد الطالب.
  const requested = (input.subject ?? "").trim() || null;
  const mentioned = requested ? null : detectSubjectMention(input.message, subjects);
  const focusSubject = requested ?? mentioned;
  if (requested && !subjects.includes(requested)) {
    return {
      outcome: "out_of_track",
      reply: "المادة دي مش من مواد مسارك، فمش هجاوب منها. اختار مادة من مواد شعبتك.",
      grounded: false,
      simplified: false,
      source: null,
      subjects,
    };
  }
  const searchSubjects = focusSubject ? [focusSubject] : subjects;

  // حارس الاختبار الجاري قبل أي استرجاع: مفيش كشف إجابة أثناء الحل.
  const active = await activeQuizQuestions(input.userId);
  if (
    active.length > 0 &&
    (asksActiveExamAnswer(input.message) || matchesActiveQuestion(input.message, active))
  ) {
    return {
      outcome: "active_quiz",
      reply: [
        "إنت بتحل اختبار دلوقتي، فمش هكشف إجابة سؤال منه — ده يبوّظ قياس مستواك.",
        "ركّز في المطلوب من السؤال، واستبعد الاختيارات اللي بتناقض القاعدة، وسلّم وبعدين تعالى نشرحه سوا بالتفصيل من بنك الأسئلة.",
      ].join("\n\n"),
      grounded: false,
      simplified: false,
      source: null,
      subjects,
    };
  }

  const rows = await retrieve(input.message, searchSubjects, canReadBooks(input.email));
  const keywords = chatKeywords(input.message, 8);
  const scored = rows
    .map((row) => scoreChatRow(row, input.message, keywords))
    .sort((a, b) => b.score - a.score || b.coverage - a.coverage);
  const best = scored[0];

  if (!best || !isReliableMatch(best, keywords)) {
    return {
      outcome: "not_found",
      reply: composeNotFoundReply(subjects),
      grounded: false,
      simplified: false,
      source: null,
      subjects,
    };
  }

  const stored = composeStoredReply(best.row);
  const simplified = await simplify(best.row, input.message);
  return {
    outcome: "grounded",
    reply: simplified ? `${stored}\n\nببساطة: ${simplified}` : stored,
    grounded: true,
    simplified: Boolean(simplified),
    source: { subject: best.row.subject ?? "", topic: best.row.topic },
    subjects,
  };
}
