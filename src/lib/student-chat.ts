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
import { studentPlanFor } from "@/lib/student-plan";
import {
  gradeScopeOrFilters,
  rowVisibleToScope,
  type StudentGradeScope,
} from "@/lib/question-grade-core";
import {
  buildSimplifyPrompt,
  chatKeywords,
  composeNotFoundReply,
  composeStoredReply,
  detectSubjectMention,
  escapeIlikeKeyword,
  isReliableMatch,
  ACTIVE_ASSESSMENT_REFUSAL,
  CHAT_GUARD_UNAVAILABLE_REFUSAL,
  EXAM_ROUND_GUARD_WINDOW_MS,
  isActiveExamRound,
  isActiveQuizSession,
  resolveChatGuard,
  scoreChatRow,
  storedAnswerText,
  validateModelReply,
  type ChatBankRow,
  type ChatGuardState,
} from "@/lib/student-chat-core";
import { personalBotReply, studentBotContext } from "@/lib/student-bot-context";
import {
  detectIntent,
  historyText,
  practicalFallback,
  type ChatAction,
  type ChatTurn,
} from "@/lib/chat-agent-core";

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
 * - تقييم جارٍ (كويز أو جولة امتحان): الشرح المنهجي كله محجوب لحد
 *   التسليم — إعادة الصياغة ما تلتفش — والحساب والأفعال شغالين.
 *   تعذر التحقق من الجلسات يقفل الشرح بس (fail-closed). السياسة
 *   ونوافذ الجلسة المهجورة موثقة في `student-chat-core`.
 *
 * حمل القاعدة: استعلام واحد محدود (40 صف) بكلمات مفتاحية على مواد
 * الطالب بس، بمهلة 8 ثوانٍ — مفيش مسح بنك كامل في كل رسالة.
 * مفيش سجل محادثات مخزّن: نص رسالة الطالب ما بيتسجلش في أي جدول،
 * واللوج أرقام تشغيلية بس.
 */

export type ChatOutcome =
  | "grounded"
  | "account"
  | "not_found"
  | "active_quiz"
  | "guard_unavailable"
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
  actions?: ChatAction[];
}

const RETRIEVE_LIMIT = 40;
const QUERY_TIMEOUT_MS = 8000;

interface FullRow extends ChatBankRow {
  format: string | null;
  language: string | null;
  grade?: number | null;
  system?: string | null;
  track?: string | null;
  answer_status: string;
  answer_confirmed: boolean | null;
  row_state: string | null;
  has_figure: boolean | null;
  needs_figure: boolean | null;
  preferred: boolean | null;
  passage_id: string | null;
  parts: unknown;
}

/**
 * حالة حارس التقييم الجاري: كويزات البنك وجولات أسئلة الامتحان
 * معًا، كل واحدة بنافذة مهجورة موثقة في النواة. أي فشل قراءة من
 * غير إثبات جلسة جارية = "unknown" فيقفل الشرح المنهجي بس.
 * ما بنقراش نص الأسئلة أصلًا: الحجب شامل، فمفيش حاجة للمطابقة.
 */
async function activeAssessmentGuard(userId: string): Promise<ChatGuardState> {
  const now = Date.now();
  let failed = false;
  try {
    const admin = createAdminClient();
    const [quiz, rounds] = await Promise.all([
      admin
        .from("quiz_sessions")
        .select("started_at, time_limit_minutes")
        .eq("user_id", userId)
        .eq("status", "in_progress")
        .not("started_at", "is", null)
        .gte("started_at", new Date(now - 6 * 60 * 60_000).toISOString())
        .order("started_at", { ascending: false })
        .limit(5)
        .abortSignal(AbortSignal.timeout(4000)),
      // exam_rounds بره أنواع القاعدة المولّدة، زي باقي مواضعها.
      // eslint-disable-next-line
      (admin.from("exam_rounds") as any)
        .select("created_at")
        .eq("user_id", userId)
        .eq("status", "in_progress")
        .gte("created_at", new Date(now - EXAM_ROUND_GUARD_WINDOW_MS).toISOString())
        .order("created_at", { ascending: false })
        .limit(3)
        .abortSignal(AbortSignal.timeout(4000)),
    ]);
    if (quiz.error || !quiz.data) failed = true;
    if (rounds.error || !rounds.data) failed = true;
    const quizActive = (quiz.data ?? []).some((session) =>
      isActiveQuizSession(session.started_at, session.time_limit_minutes, now)
    );
    const roundActive = ((rounds.data ?? []) as { created_at: string | null }[]).some(
      (round) => isActiveExamRound(round.created_at, now)
    );
    if (quizActive || roundActive) return "active";
  } catch {
    failed = true;
  }
  return failed ? "unknown" : "none";
}

async function retrieve(
  message: string,
  subjects: string[],
  gateOpen: boolean,
  gradeScope: StudentGradeScope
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
      "id, subject, topic, format, language, grade, system, track, question, options, correct_index, model_answer, explanation, source_book, answer_status, answer_confirmed, row_state, has_figure, needs_figure, preferred, passage_id, parts"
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
  // بُعد الصف (هجرة 062): الشات بيسترجع من منهج الطالب بس.
  for (const filter of gradeScopeOrFilters(gradeScope)) {
    query = query.or(filter);
  }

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
    if (!rowVisibleToScope(row, gradeScope)) return false;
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

/**
 * أسئلة الطالب عن حسابه وأقسامه (مواده/مساره/لغته/نتائجه/أخطاؤه/
 * خطة مذاكرته/اشتراكه): رد حتمي من بياناته هو بس، كل استعلام مقيّد
 * بـ user_id صاحب الجلسة. بيرجع null لو السؤال مش من النوع ده فيكمل
 * مسار بنك الأسئلة العادي. مفيش نموذج هنا — أرقام من القاعدة بس.
 */
async function accountReply(
  userId: string,
  message: string,
  personalization: Personalization,
  subjects: string[]
): Promise<{ reply: string; actions?: ChatAction[] } | null> {
  const text = message.replace(/[؟?!.،]/g, " ");
  const has = (...words: string[]) => words.some((w) => text.includes(w));
  const admin = createAdminClient();
  if (has("انهارده", "النهارده", "ورايا", "اللي عليا", "مهامي", "كويزاتي", "واجباتي", "امتحاناتي", "تقييماتي", "مدرسيني", "مجموعاتي", "كودي عند", "مواعيدي", "حصصي", "جدولي", "فيديوهاتي", "محاضراتي", "مشاهداتي", "نتائجي", "نتيجتي", "درجاتي", "تقدر تعمل", "تقدر تساعدني", "انت مين", "إنت مين", "اسمك ايه", "قدراتك")) {
    const personal = personalBotReply(message, await studentBotContext(userId));
    if (personal) return personal;
  }

  if (has("أخطائي", "غلطاتي", "أخطاء محتاجة مراجعة", "غلطات محتاجة")) {
    const [dueResult, totalResult] = await Promise.all([
      admin
        .from("student_mistakes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .lte("last_seen_at", new Date().toISOString())
        .abortSignal(AbortSignal.timeout(5000)),
      admin
        .from("student_mistakes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .abortSignal(AbortSignal.timeout(5000)),
    ]);
    if (dueResult.error || totalResult.error) throw new Error("student chat: mistakes query failed");
    const due = dueResult.count ?? 0;
    const total = totalResult.count ?? 0;
    return { reply: total === 0
      ? "لسه مفيش أخطاء محفوظة عندك في قسم «أخطائي». أي سؤال تغلط فيه في كويز أو امتحان أو اختبار هيتحفظ هناك ويرجع لك في ميعاد مراجعته."
      : `عندك ${total} غلطة محفوظة في قسم «أخطائي»، منها ${due} مستحقة للمراجعة دلوقتي. ادخل قسم «أخطائي» وراجعها وحلّها تاني لحد ما تثبت.` };
  }

  if (has("نتائجي", "نتيجتي", "درجاتي", "آخر كويز", "نتائج الكويز", "متوسطي")) {
    const { data, error } = await admin
      .from("quiz_sessions")
      .select("subject, topic, score, num_questions, created_at")
      .eq("user_id", userId)
      .eq("status", "submitted")
      .order("created_at", { ascending: false })
      .limit(20)
      .abortSignal(AbortSignal.timeout(5000));
    if (error) throw new Error("student chat: results query failed");
    const rows = (data ?? []).filter(
      (r) => typeof r.score === "number" && r.num_questions
    );
    if (rows.length === 0) {
      return { reply: "لسه مفيش نتائج كويزات مسلّمة عندك. ابدأ أول كويز من «بنك الأسئلة» ونتيجته هتظهر في «سجل النتائج» وهقدر ألخصهالك هنا." };
    }
    const pcts = rows.map((r) => Math.round(((r.score as number) / (r.num_questions as number)) * 100));
    const average = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
    const latest = rows
      .slice(0, 5)
      .map((r, i) => `• ${r.subject ?? "كويز"}${r.topic ? ` — ${r.topic}` : ""}: ${r.score}/${r.num_questions} (${pcts[i]}٪)`)
      .join("\n");
    return { reply: `آخر نتائجك المسلّمة (متوسط آخر ${rows.length} كويز: ${average}٪):\n${latest}\nالتفاصيل الكاملة في قسم «سجل النتائج».` };
  }

  if (has("خطة المذاكرة", "خطط المذاكرة", "خطة مذاكرة", "خطط متبقية", "خطط باقية")) {
    const plan = await studentPlanFor(userId);
    const since = new Date();
    if (plan.plan !== "free") {
      since.setUTCDate(1);
      since.setUTCHours(0, 0, 0, 0);
    } else {
      since.setTime(0);
    }
    const { count, error } = await admin
      .from("study_plans")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", since.toISOString())
      .abortSignal(AbortSignal.timeout(5000));
    if (error) throw new Error("student chat: study plans query failed");
    const used = count ?? 0;
    const limit = plan.limits.studyPlansPerMonth;
    return { reply: limit === null
      ? `خطط المذاكرة على باقتك «${plan.label}» بلا حد شهري، وعملت ${used} خطة لحد دلوقتي. اعمل خطة جديدة من قسم «خطط المذاكرة».`
      : `على باقتك «${plan.label}» ليك ${limit} ${limit === 1 ? "خطة مذاكرة" : "خطط مذاكرة"} ${plan.plan === "free" ? "عند التسجيل" : "في الشهر"}، استخدمت ${used} ومتبقي لك ${Math.max(0, limit - used)}. اعمل خطتك من قسم «خطط المذاكرة».` };
  }

  if (has("اشتراكي", "باقتي", "حدود خطتي", "خطة الاشتراك", "الاشتراك الحالي", "باقة الاشتراك")) {
    const plan = await studentPlanFor(userId);
    const l = plan.limits;
    const perDay = (v: number | null) => (v === null ? "بلا حد" : `${v} في اليوم`);
    return { reply: [
      `باقتك الحالية: «${plan.label}».`,
      `كويزات بنك الأسئلة: ${perDay(l.bankQuizzesPerDay)}، وكل كويز لحد ${l.questionsPerQuiz} سؤال.`,
      `جولات أسئلة الامتحان: ${perDay(l.examRoundsPerDay)}.`,
      `خطط المذاكرة: ${l.studyPlansPerMonth === null ? "بلا حد" : `${l.studyPlansPerMonth} ${plan.plan === "free" ? "عند التسجيل" : "في الشهر"}`}.`,
      "تفاصيل الباقات والتفعيل في قسم «الاشتراك» عندك.",
    ].join("\n") };
  }

  if (has("موادي", "مساري", "شعبتي", "صفي", "لغة دراستي", "لغتي", "بياناتي الدراسية", "مواد شعبت")) {
    const { data: profile } = await admin
      .from("student_profiles")
      .select("study_language")
      .eq("user_id", userId)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle<{ study_language: string | null }>();
    const language =
      profile?.study_language === "en"
        ? "الإنجليزية"
        : profile?.study_language === "ar"
          ? "العربية"
          : profile?.study_language ?? "مش مسجلة";
    return { reply: [
      `صفك: ${personalization.gradeName ?? "مش مسجل"}${personalization.trackName ? ` — شعبة ${personalization.trackName}` : ""}.`,
      `لغة دراستك المسجلة: ${language}، وأسئلة البنك بتجيلك بيها (مادة اللغة نفسها استثناء طبيعي).`,
      `موادك: ${subjects.join("، ")}.`,
      "أنا بجاوبك من مواد مسارك دي بس، ومن بنك الأسئلة الموثق فقط.",
    ].join("\n") };
  }

  return null;
}

/**
 * شرح عام خطوة بخطوة لما البنك ما يلاقيش نتيجة موثوقة — موسوم صراحة
 * إنه مش من البنك، ومقيد بمواد الطالب، وبلا اختراع أسئلة بنك أو أرقام
 * حسابات من غير خطوات. حارس الاختبار الجاري بيعدي قبلها دايمًا.
 */
function arithmeticClaimsValid(text: string): boolean {
  const normalized = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/,/g, ".");
  const patterns = [
    /(\d+(?:\.\d+)?)\s*(?:×|x|\*)\s*(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)/gi,
    /(\d+(?:\.\d+)?)\s+في\s+(\d+(?:\.\d+)?)\s+(?:تطلع|تساوي|يبقى|النتيجة)\s+(\d+(?:\.\d+)?)/g,
  ];
  for (const pattern of patterns) {
    for (const match of normalized.matchAll(pattern)) {
      const expected = Number(match[1]) * Number(match[2]);
      if (Math.abs(expected - Number(match[3])) > 0.01) return false;
    }
  }
  return true;
}

async function generalTutorReply(
  message: string,
  subjects: string[],
  history: ChatTurn[]
): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
  try {
    const prompt = [
      "إنت مدرس مصري شاطر داخل منصة نظملي، بتتكلم عربي مصري طبيعي وبتشرح بثقة خطوة بخطوة.",
      `مواد الطالب: ${subjects.join("، ")}. اشرح بس في نطاق مواد دراسية ثانوية، ولو الطلب بره المذاكرة اعتذر بجملة وارجع بيه لدرس أو كويز.`,
      "حلّل في دماغك: الطالب تايه في إيه؟ ابدأ من الفكرة الأساسية، مثال بسيط، وبعدين التطبيق. لو مسألة حسابية اعرض الخطوات وراجع الناتج قبل ما تكتبه.",
      "ممنوع تدّعي إن شرحك من بنك الأسئلة، وممنوع تخترع سؤال بنك أو درجة أو معلومة عن حساب الطالب.",
      "ممنوع تقول معرفش وتسكت: لو المعلومة ناقصة ادّي أقرب شرح مفيد واسأل سؤالًا واحدًا محددًا في الآخر.",
      "200 كلمة كحد أقصى، بلا روابط وبلا ماركداون.",
      "لو الطالب طلب أسئلة تدريب: اكتب الأسئلة المطلوبة في نفس الموضوع بالظبط، اختيارات واضحة، ومن غير الإجابات أو تلميحها لو طلب كده، وقوله يبعت إجاباته وانت تصححها.",
      "لو طلب تلخيص: نقاط قصيرة مرتبة في نفس الموضوع بالظبط.",
      "راجع أي عملية حسابية مرتين قبل كتابة نتيجتها؛ ممنوع مثال عددي نتيجته غلط.",
      ...(attempt ? ["المحاولة السابقة كان فيها خطأ حسابي أو خروج عن الموضوع. صحح وركز في طلب الطالب حرفيًا."] : []),
      ...(history.length ? ["", "سياق المحادثة:", historyText(history)] : []),
      "",
      `رسالة الطالب: ${message}`,
    ].join("\n");
    const text = await Promise.race([
      coachReply({ prompt, feature: "student-chat" }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("tutor timeout")), 15000)),
    ]);
    const clean = text.replace(/<[^>]*>/g, " ").replace(/https?:\/\/\S+/g, "").trim();
    if (clean.length >= 20 && clean.length <= 2500 && arithmeticClaimsValid(clean)) return clean;
  } catch {
    return null;
  }
  }
  return null;
}

function actionReply(
  intent: ReturnType<typeof detectIntent>,
  focusSubject: string | null,
  subjects: string[]
): { reply: string; actions: ChatAction[] } | null {
  const subjectQuery = focusSubject ? `?subject=${encodeURIComponent(focusSubject)}` : "";
  switch (intent) {
    case "start_quiz":
      return {
        reply: focusSubject
          ? `جاهز. افتح بنك ${focusSubject} واختار الفصل وعدد الأسئلة والمستوى، ودوس «ابدأ الاختبار» — الأسئلة بتتخلط جديد كل مرة ومفيش إجابة بتظهر قبل التسليم.`
          : `جاهز. اختار المادة من بنك الأسئلة (${subjects.slice(0, 4).join("، ")}…) وبعدين الفصل ودوس «ابدأ الاختبار».`,
        actions: [{ label: focusSubject ? `ابدأ كويز ${focusSubject}` : "افتح بنك الأسئلة", href: `/student/bank${subjectQuery}`, kind: "open" }],
      };
    case "review_mistakes":
      return {
        reply: "يلا نثبّت اللي وقع منك: افتح «أخطائي» وحلّ المستحق للمراجعة دلوقتي، وكل غلطة هترجع لك في ميعادها لحد ما تثبت.",
        actions: [{ label: "راجع أخطائي", href: "/student/mistakes", kind: "open" }],
      };
    case "study_plan":
      return {
        reply: "أقدر أجهز لك خطة مذاكرة لحد يوم الامتحان. افتح صفحة الخطة واختار المادة وتاريخ الامتحان، وأنا أوزع لك الأيام مراجعة وحل.",
        actions: [{ label: "اعمل خطة مذاكرة", href: "/student/study-plan", kind: "open" }],
      };
    case "summary":
      return {
        reply: "اكتب اسم الدرس هنا وأنا ألخصه لك على طول، أو افتح الملخصات لو عاوز تلخيص ملف أو مذكرة.",
        actions: [{ label: "افتح الملخصات", href: "/student/summaries", kind: "open" }],
      };
    default:
      return null;
  }
}

export async function answerStudentChat(input: {
  userId: string;
  email: string | null;
  message: string;
  subject?: string | null;
  history?: ChatTurn[];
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

  // أسئلة الحساب وأفعال التنقل لا تكشف إجابة، فتفضل شغالة حتى
  // أثناء تقييم جارٍ أو تعذر التحقق منه. أي حاجة تانية شرح منهجي.
  const account = await accountReply(input.userId, input.message, personalization, subjects);
  if (account) {
    return {
      outcome: "account",
      reply: account.reply,
      grounded: true,
      simplified: false,
      source: null,
      subjects,
      actions: account.actions ?? [],
    };
  }

  const action = actionReply(detectIntent(input.message), focusSubject, subjects);
  if (action) {
    return {
      outcome: "account",
      reply: action.reply,
      grounded: true,
      simplified: false,
      source: null,
      subjects,
      actions: action.actions,
    };
  }

  // حارس التقييم الجاري قبل أي استرجاع بنك أو شرح عام: حجب شامل
  // للشرح المنهجي أثناء الجلسة (إعادة الصياغة ما تلتفش)، وقفل
  // عند تعذر التحقق. الرفض بلا إجابة وبلا تلميح حل.
  const guardDecision = resolveChatGuard(await activeAssessmentGuard(input.userId), false);
  if (guardDecision !== "allow") {
    return {
      outcome: guardDecision === "block_active" ? "active_quiz" : "guard_unavailable",
      reply:
        guardDecision === "block_active"
          ? ACTIVE_ASSESSMENT_REFUSAL
          : CHAT_GUARD_UNAVAILABLE_REFUSAL,
      grounded: false,
      simplified: false,
      source: null,
      subjects,
    };
  }

  const directLearning = /(اشرح|لخص|ملخص|اعملي\s+\d*\s*أسئلة|اعمل\s+\d*\s*أسئلة|أسئلة تدريب)/.test(input.message);
  if (directLearning) {
    const tutor = await generalTutorReply(input.message, subjects, input.history ?? []);
    if (tutor) {
      return {
        outcome: "not_found",
        reply: tutor,
        grounded: false,
        simplified: false,
        source: null,
        subjects,
        actions: [{ label: "اتمرّن من بنك الأسئلة", href: "/student/bank", kind: "open" }],
      };
    }
  }

  const rows = await retrieve(
    input.message,
    searchSubjects,
    canReadBooks(input.email),
    personalization.gradeScope
  );
  const keywords = chatKeywords(input.message, 8);
  const scored = rows
    .map((row) => scoreChatRow(row, input.message, keywords))
    .sort((a, b) => b.score - a.score || b.coverage - a.coverage);
  const best = scored[0];

  if (!best || !isReliableMatch(best, keywords)) {
    const tutor = await generalTutorReply(input.message, subjects, input.history ?? []);
    if (tutor) {
      return {
        outcome: "not_found",
        reply: `${tutor}\n\n(شرح عام مني، مش من بنك الأسئلة الموثق — لو عاوز سؤال بنك بإجابته الموثقة اكتب اسم الدرس بالظبط.)`,
        grounded: false,
        simplified: false,
        source: null,
        subjects,
        actions: [{ label: "اتمرّن من بنك الأسئلة", href: "/student/bank", kind: "open" }],
      };
    }
    return {
      outcome: "not_found",
      reply: practicalFallback({
        reason: composeNotFoundReply(subjects),
        alternative: "اكتب اسم الدرس أو نص السؤال زي ما هو، أو ابدأ كويز في المادة وأنا أشرح لك أخطاءك بعد التسليم.",
        question: "إيه اسم الدرس اللي واقف معاك بالظبط؟",
      }),
      grounded: false,
      simplified: false,
      source: null,
      subjects,
      actions: [{ label: "افتح بنك الأسئلة", href: "/student/bank", kind: "open" }],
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
