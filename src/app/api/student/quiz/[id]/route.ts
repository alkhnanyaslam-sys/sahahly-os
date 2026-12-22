import { createHash } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveCorrectIndex } from "@/lib/answer-index";
import { answerProvenance } from "@/lib/answer-provenance";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import {
  figurePathsInQuestions,
  figuresFor,
  signFigurePaths,
  type FiguredQuestion,
} from "@/lib/quiz-figures";

export const runtime = "nodejs";

const GRACE_MS = 15_000;

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({
    action: z.literal("self-mark"),
    question_id: z.number().int().min(1),
    missed: z.array(z.number().int().min(0).max(20)).max(20),
    /** بلاغ الطالب إن السؤال أو الإجابة النموذجية فيها خطأ. */
    flagged: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("submit"),
    // اختيار من متعدد = رقم الخيار، والسؤال المكتوب = نص إجابة الطالب.
    answers: z.record(z.string(), z.union([z.number().int().min(0).max(9), z.string().max(5000)])),
  }),
]);

interface PublicQuestion {
  id: number;
  format?: string;
  question: string;
  options: string[];
  /** النص اللي السؤال بيتقرأ منه، لو السؤال بيشاور على قطعة. */
  passage?: string | null;
  /** أشكال مقصوصة من صفحة المصدر: مسارات في bucket خاص، مش روابط. */
  figures?: { path?: string }[];
}

/**
 * الأسئلة اللي بتوصل للطالب: نفس الصفوف المخزّنة وأشكالها موقّعة الآن.
 *
 * التوقيع هنا مش في مسار الإنشاء: الرابط الموقّع بيعيش ساعة، والكويز بيتفتح
 * لما الطالب يفتحه، مش لما اتعمل. كويز اتعمل بالليل واتفتح الصبح بروابط ميتة
 * = سؤال مكسور، واللي بيشوفه هو اللي بيبطأ.
 */
async function servedQuestions(
  admin: ReturnType<typeof createAdminClient>,
  stored: PublicQuestion[]
): Promise<(PublicQuestion & FiguredQuestion)[]> {
  const signed = await signFigurePaths(admin, figurePathsInQuestions(stored));
  return stored.map((question) => ({
    ...question,
    ...figuresFor(question.figures, signed),
  }));
}
interface AnswerKeyItem {
  id: number;
  format?: string;
  correct_index: number | null;
  explanation: string;
  model_answer?: string;
  scoring_points?: string[];
  /** حالة الإجابة في البنك: official يعني مفتاح الوزارة نفسها، وغيره مرجّح. */
  answer_status?: string | null;
  /** درجة السؤال من البنك. الفاضي معناه درجة واحدة. */
  marks?: number | null;
  /**
   * المصدر المكتوب على الصف. الحالة لوحدها مش كفاية: صف حالة إجابته official
   * ومصدره ناشر تجاري إجابته منشورة مش وزارية، والوسم بيتاخد من الاتنين مع
   * بعض (answerProvenance). الصفوف القديمة اللي في مفتاحها مفيش مصدر بتفضل
   * زي ما هي - الغياب مش دليل، فبيتعامل معاها بقاعدة الحالة القديمة.
   */
  source_book?: string | null;
  /** الصف اللي السؤال جاي منه، عشان الشرح الناقص في مفتاح قديم يتقرا من البنك. */
  bank_row_id?: string | null;
  explanation_source?: string | null;
  /**
   * الخيارات اللي بتتحسب صح في صف اختياراته متطابقة نصًا. بتتخزّن مع مفتاح
   * الكويز وقت التوليد، فالاختبار القديم بيتصحح باللي كان وقتها حتى لو الصف
   * اتغير بعد كده.
   */
  accepted_indices?: number[] | null;
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return Response.json({ error: "البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: session } = await admin
    .from("quiz_sessions")
    .select(
      "id, user_id, subject, topic, status, questions, num_questions, time_limit_minutes, started_at"
    )
    .eq("id", id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (!session) {
    return Response.json({ error: "الكويز ده مش موجود." }, { status: 404 });
  }

  // كويز من غير وقت (time_limit_minutes = null) مفيش له سقف زمني.
  const limitMs =
    typeof session.time_limit_minutes === "number" ? session.time_limit_minutes * 60_000 : null;

  if (parsed.data.action === "start") {
    if (session.status === "ready") {
      const startedAt = new Date().toISOString();
      const { data: startedRows, error } = await admin
        .from("quiz_sessions")
        .update({ status: "in_progress", started_at: startedAt })
        .eq("id", session.id)
        .eq("status", "ready")
        .select("id");
      if (!error && (!startedRows || startedRows.length === 0)) {
        // تبويب تاني بدأ الكويز قبلنا: الوقت بيتحسب من بدايته هو، مش من هنا.
        const { data: fresh } = await admin
          .from("quiz_sessions")
          .select("status, started_at")
          .eq("id", session.id)
          .eq("user_id", student.userId)
          .maybeSingle();
        if (fresh?.status === "in_progress" && fresh.started_at) {
          const remaining =
            limitMs === null ? null : new Date(fresh.started_at).getTime() + limitMs - Date.now();
          return Response.json({
            ok: true,
            questions: await servedQuestions(admin, session.questions as PublicQuestion[]),
            remaining_ms: remaining === null ? null : Math.max(0, remaining),
            subject: session.subject,
            topic: session.topic,
          });
        }
        return Response.json(
          { error: "مش قادرين نبدأ الكويز ده.", status: fresh?.status ?? session.status },
          { status: 409 }
        );
      }
      if (error) {
        return Response.json({ error: "مقدرناش نبدأ الكويز. جرّب تاني." }, { status: 500 });
      }
      return Response.json({
        ok: true,
        questions: await servedQuestions(admin, session.questions as PublicQuestion[]),
        remaining_ms: limitMs,
        subject: session.subject,
        topic: session.topic,
      });
    }

    if (session.status === "in_progress" && session.started_at) {
      const remaining =
        limitMs === null ? null : new Date(session.started_at).getTime() + limitMs - Date.now();
      return Response.json({
        ok: true,
        questions: await servedQuestions(admin, session.questions as PublicQuestion[]),
        remaining_ms: remaining === null ? null : Math.max(0, remaining),
        subject: session.subject,
        topic: session.topic,
      });
    }

    return Response.json(
      { error: "مش قادرين نبدأ الكويز ده.", status: session.status },
      { status: 409 }
    );
  }

  // تقييم الطالب لنفسه في سؤال مكتوب: يُحفظ مع إجاباته في نفس الصف.
  if (parsed.data.action === "self-mark") {
    const selfMark = parsed.data;
    // التقييم الذاتي بعد التسليم بس: قبل كده الطالب لسه ما شافش نموذج
    // الإجابة، ونداء مباشر كان بيكتب في answers وبيزوّد عدّاد أخطائه.
    if (session.status !== "submitted" && session.status !== "expired") {
      return Response.json({ error: "سلّم الكويز الأول وبعدين قيّم نفسك." }, { status: 409 });
    }
    const askedQuestion = (session.questions as PublicQuestion[]).find(
      (entry) => entry.id === selfMark.question_id
    );
    if (!askedQuestion || (askedQuestion.format ?? "mcq") === "mcq") {
      return Response.json({ error: "السؤال ده مش سؤال مكتوب في الكويز ده." }, { status: 400 });
    }
    const { data: selfKeyRow } = await admin
      .from("quiz_answer_keys")
      .select("answer_key")
      .eq("session_id", session.id)
      .maybeSingle();
    const selfKeyItem = ((selfKeyRow?.answer_key ?? []) as AnswerKeyItem[]).find(
      (entry) => entry.id === selfMark.question_id
    );
    const pointsCount = (selfKeyItem?.scoring_points ?? []).length;
    if (selfMark.missed.some((point) => point >= pointsCount)) {
      return Response.json({ error: "نقاط التقييم مش مظبوطة." }, { status: 400 });
    }
    const { data: row } = await admin
      .from("quiz_sessions")
      .select("answers")
      .eq("id", session.id)
      .eq("user_id", student.userId)
      .maybeSingle();

    const existing = (row?.answers ?? {}) as Record<string, number | string>;
    const key = `self:${selfMark.question_id}`;
    const previousMissed = typeof existing[key] === "string" ? existing[key] : null;
    const missedChanged = previousMissed !== JSON.stringify([...selfMark.missed].sort((a, b) => a - b));
    const merged: Record<string, number | string> = {
      ...existing,
      [key]: JSON.stringify([...selfMark.missed].sort((a, b) => a - b)),
    };
    if (selfMark.flagged) merged[`flag:${selfMark.question_id}`] = "1";

    const { error: markError } = await admin
      .from("quiz_sessions")
      .update({ answers: merged })
      .eq("id", session.id)
      .eq("user_id", student.userId);

    if (markError) {
      return Response.json({ error: "مقدرناش نحفظ التقييم. جرّب تاني." }, { status: 500 });
    }

    // نفس قائمة المراجعة: سؤال مكتوب فيه نقطة ناقصة يدخل الطابور زي أي خطأ.
    let queued = false;
    // ضغط متكرر على «احفظ تقييمي» بنفس النقاط ما يزوّدش عدّاد الأخطاء كل مرة.
    if (selfMark.missed.length > 0 && missedChanged) {
      const { data: keyRow } = await admin
        .from("quiz_answer_keys")
        .select("answer_key")
        .eq("session_id", session.id)
        .maybeSingle();
      const items = (keyRow?.answer_key ?? []) as AnswerKeyItem[];
      const item = items.find((entry) => entry.id === selfMark.question_id);
      const asked = (session.questions as PublicQuestion[]).find(
        (entry) => entry.id === selfMark.question_id
      );

      if (item && asked && (item.format ?? "mcq") !== "mcq") {
        const question = asked.question.trim();
        const questionHash = createHash("sha256").update(question).digest("hex");
        const nowIso = new Date().toISOString();

        const { data: existingRow } = await admin
          .from("student_mistakes")
          .select("id, times_wrong, times_right")
          .eq("user_id", student.userId)
          .eq("question_hash", questionHash)
          .maybeSingle();

        if (existingRow) {
          await admin
            .from("student_mistakes")
            .update({
              times_wrong: (existingRow.times_wrong ?? 0) + 1,
              times_right:
                (existingRow.times_wrong ?? 0) > 0
                  ? 0
                  : Math.max(0, (existingRow.times_right ?? 0) - 1),
              last_wrong_at: nowIso,
              last_seen_at: nowIso,
            })
            .eq("id", existingRow.id)
            .eq("user_id", student.userId);
        } else {
          await admin.from("student_mistakes").insert({
            user_id: student.userId,
            subject: session.subject,
            topic: session.topic ?? null,
            question,
            options: [],
            correct_index: null,
            format: item.format ?? "short_answer",
            model_answer: item.model_answer ?? "",
            scoring_points: item.scoring_points ?? [],
            explanation: item.explanation ?? "",
            question_hash: questionHash,
            last_wrong_at: nowIso,
            last_seen_at: nowIso,
          });
        }
        queued = true;
      }
    }

    return Response.json({ ok: true, missed: selfMark.missed, queued });
  }

  // submit
  if (session.status !== "in_progress" || !session.started_at) {
    return Response.json({ error: "مش قادرين نسلّم الكويز ده.", status: session.status }, { status: 409 });
  }

  const deadline =
    limitMs === null ? Number.POSITIVE_INFINITY : new Date(session.started_at).getTime() + limitMs;
  const late = Date.now() > deadline + GRACE_MS;

  const { data: keyRow } = await admin
    .from("quiz_answer_keys")
    .select("answer_key")
    .eq("session_id", session.id)
    .maybeSingle();

  if (!keyRow) {
    return Response.json({ error: "مقدرناش نصحح الكويز. جرّب تاني." }, { status: 500 });
  }

  const key = keyRow.answer_key as AnswerKeyItem[];
  if (!Array.isArray(key) || key.length === 0) {
    return Response.json({ error: "الكويز ده مفيهوش أسئلة جاهزة للتصحيح." }, { status: 409 });
  }
  // إجابات لأسئلة مش في الكويز، أو اختيار بره اختيارات السؤال، أو نص في سؤال
  // اختيارات: مدخلات خاطئة ما تتخزنش ولا تتحسب. بنحتفظ بس بإجابة كل سؤال
  // معروف بنوعه الصح.
  const questionsByIdForAnswers = new Map(
    ((session.questions ?? []) as PublicQuestion[]).map((question) => [question.id, question])
  );
  const answers: Record<string, number | string> = {};
  for (const item of key) {
    const raw = parsed.data.answers[String(item.id)];
    if (raw === undefined) continue;
    const isMcqItem = (item.format ?? "mcq") === "mcq";
    if (isMcqItem) {
      const optionCount = questionsByIdForAnswers.get(item.id)?.options?.length ?? 0;
      if (typeof raw !== "number" || raw < 0 || raw >= optionCount) {
        return Response.json({ error: "فيه اختيار مش من اختيارات سؤاله. حدّث الصفحة وجرّب تاني." }, { status: 400 });
      }
      answers[String(item.id)] = raw;
    } else if (typeof raw === "string") {
      answers[String(item.id)] = raw;
    } else {
      return Response.json({ error: "إجابة السؤال المكتوب لازم تكون نص." }, { status: 400 });
    }
  }

  // المراجعة بتعرض السؤال تاني، فشكله لازم يتوقّع تاني كمان: الرابط اللي اتوقّع
  // مع فتح الكويز ممكن يكون خلص لو الطالب قعد أطول من ساعة.
  const servedForReview = await servedQuestions(admin, session.questions as PublicQuestion[]);
  const figuresById = new Map(servedForReview.map((question) => [question.id, question]));

  let score = 0;
  let mcqTotal = 0;
  let mcqMarks = 0;
  const optionsById = new Map(
    ((session.questions ?? []) as PublicQuestion[]).map((question) => [question.id, question.options ?? []])
  );
  // الشرح ممكن يكون ناقص في مفتاح اتولد قبل ما الصف ياخد شرح، أو في سؤال
  // مولّد من غير شرح. بنقراه من البنك وقت المراجعة بدل ما الطالب يشوف إجابة
  // من غير سبب. الصف اللي لسه من غير شرح بيفضل من غير شرح: مفيش صندوق فاضي
  // ولا بديل. الشرح مادة دراسية تحت الإجابة، مش عنوان.
  const missingExplanation = key
    .filter((item) => !(item.explanation ?? "").trim() && item.bank_row_id)
    .map((item) => item.bank_row_id as string);
  const explanationFromBank = new Map<string, { text: string; source: string | null }>();
  if (missingExplanation.length > 0) {
    const { data: bankData } = await admin
      .from("question_bank")
      .select("id, explanation, explanation_source")
      .in("id", missingExplanation);
    const bankRows = (bankData ?? []) as Array<{
      id: string;
      explanation: string | null;
      explanation_source: string | null;
    }>;
    for (const row of bankRows) {
      const text = String(row.explanation ?? "").trim();
      if (text) {
        explanationFromBank.set(String(row.id), {
          text,
          source: (row.explanation_source as string | null) ?? null,
        });
      }
    }
  }
  const explanationFor = (item: AnswerKeyItem): { text: string; source: string | null } => {
    const stored = (item.explanation ?? "").trim();
    if (stored) return { text: stored, source: item.explanation_source ?? null };
    return explanationFromBank.get(item.bank_row_id ?? "") ?? { text: "", source: null };
  };
  const review = key.map((item) => {
    const chosen = answers[String(item.id)];
    const isMcq = (item.format ?? "mcq") === "mcq";
    if (isMcq) mcqTotal += 1;
    // الخيار الصح بيتقرا من نص الإجابة، مش من الرقم المخزّن: المصفوفة المتبدّلة
    // بتحط الرقم على خيار غلط، والنص بيفضل صح.
    const resolved = resolveCorrectIndex({
      options: optionsById.get(item.id) ?? [],
      answerText: item.model_answer ?? "",
      stored: item.correct_index,
      acceptedIndices: item.accepted_indices ?? null,
    });
    // الاختيار بيتحسب صح لو هو في المجموعة المقبولة، مش لو هو الرقم المخزّن
    // بس. صف من غير مجموعة = خيار واحد، فالسلوك القديم زي ما هو.
    const correct = isMcq && typeof chosen === "number" && resolved.accepted.includes(chosen);
    // الدرجة بتيجي من الصف نفسه: سؤال الوزارة بدرجتين مش زي سؤال بدرجة.
    // كان `score += 1` و`total: key.length`، فالورقة اللي فيها ١٩ سؤال بدرجتين
    // كانت بتتعرض «٥١ من ٥١» بدل «٥١ من ٧٠». (قرار ٢١ ديسمبر ٢١:٣٠.)
    const mark = typeof item.marks === "number" && item.marks > 0 ? item.marks : 1;
    if (isMcq) mcqMarks += mark;
    if (correct) score += mark;
    return {
      id: item.id,
      format: item.format ?? "mcq",
      chosen: typeof chosen === "number" ? chosen : null,
      written: typeof chosen === "string" ? chosen : null,
      correct_index: resolved.index,
      accepted_indices: resolved.accepted,
      is_correct: isMcq ? correct : null,
      explanation: explanationFor(item).text,
      explanation_source: explanationFor(item).source,
      model_answer: item.model_answer ?? "",
      scoring_points: item.scoring_points ?? [],
      answer_status: item.answer_status ?? null,
      // نفس السبب: اسم الكتاب مايخرجش في رد الشبكة، والقرار بيتاخد هنا.
      // الوسم نفسه بيتحسب هنا وبس، ومابيتشال معاه اسم الكتاب.
      answer_badge: answerProvenance({ status: item.answer_status ?? "", source: item.source_book ?? null }).badge,
      answer_note: answerProvenance({ status: item.answer_status ?? "", source: item.source_book ?? null }).note,
      figures: figuresById.get(item.id)?.figures ?? [],
      figure_unavailable: figuresById.get(item.id)?.figure_unavailable === true,
    };
  });

  const { data: submittedRows, error: updateError } = await admin
    .from("quiz_sessions")
    .update({
      status: late ? "expired" : "submitted",
      answers,
      score,
      finished_at: new Date().toISOString(),
    })
    .eq("id", session.id)
    .eq("status", "in_progress")
    .select("id");

  if (updateError) {
    return Response.json({ error: "مقدرناش نحفظ النتيجة. جرّب تاني." }, { status: 500 });
  }
  if (!submittedRows || submittedRows.length === 0) {
    // تسليم تاني (تبويب/ضغط متكرر) سبقنا: النتيجة المحفوظة هي الأولى،
    // وماينفعش نرجّع نتيجة تانية ولا نزوّد عدّادات الأخطاء مرة كمان.
    return Response.json(
      { error: "الكويز ده اتسلّم قبل كده.", status: "submitted" },
      { status: 409 }
    );
  }

  // كل سؤال أخطأ فيه الطالب يدخل قائمة المراجعة فورًا، ثم يتباعد حسب إجاباته.
  // السؤال بيتحسب خطأ لو الاختيار مش في المجموعة المقبولة. المقارنة بالرقم
  // المخزّن لوحده كانت بتحط السؤال في قائمة الأخطاء على طالب اختار الخيار
  // التوأم اللي بيتحسب صح.
  const reviewById = new Map(review.map((item) => [item.id, item]));
  const wrongItems = key.filter((item) => {
    if ((item.format ?? "mcq") !== "mcq") return false;
    // نفس الحكم اللي اتحسبت بيه الدرجة (resolveCorrectIndex)، مش الرقم
    // المخزّن لوحده — وإلا طالب صح يدخل قائمة الأخطاء.
    return reviewById.get(item.id)?.is_correct !== true;
  });
  if (wrongItems.length > 0) {
    const questionsById = new Map(
      (session.questions as PublicQuestion[]).map((q) => [q.id, q])
    );
    const nowIso = new Date().toISOString();
    const rows = wrongItems
      .map((item) => {
        const q = questionsById.get(item.id);
        const question = (q?.question ?? "").trim();
        return {
          user_id: student.userId,
          subject: session.subject,
          topic: session.topic ?? null,
          question,
          options: q?.options ?? [],
          correct_index: reviewById.get(item.id)?.correct_index ?? item.correct_index,
          explanation: explanationFor(item).text,
          // نسجّل اللي الطالب شافه وقتها، مش اللي السؤال بقى عليه بعدين.
          answer_status: item.answer_status ?? null,
          question_hash: createHash("sha256").update(question).digest("hex"),
          last_wrong_at: nowIso,
          last_seen_at: nowIso,
        };
      })
      .filter((row) => row.question.length > 0);

    if (rows.length > 0) {
      const hashes = rows.map((row) => row.question_hash);
      const { data: existingRows } = await admin
        .from("student_mistakes")
        .select("id, question_hash, times_right, times_wrong")
        .eq("user_id", student.userId)
        .in("question_hash", hashes);
      const existingByHash = new Map(
        (existingRows ?? []).map((row) => [row.question_hash, row])
      );

      const toInsert = rows.filter((row) => !existingByHash.has(row.question_hash));
      const toBump = rows.filter((row) => existingByHash.has(row.question_hash));

      if (toInsert.length > 0) {
        await admin.from("student_mistakes").insert(toInsert);
      }
      await Promise.all(
        toBump.map((row) => {
          const existing = existingByHash.get(row.question_hash);
          return admin
            .from("student_mistakes")
            .update({
              times_wrong: (existing?.times_wrong ?? 0) + 1,
              // خطأ في كويز جديد: ينزل درجة واحدة، وللدرجة الأولى فقط لو تكرر الخطأ.
              times_right:
                (existing?.times_wrong ?? 0) > 0
                  ? 0
                  : Math.max(0, (existing?.times_right ?? 0) - 1),
              last_wrong_at: nowIso,
              last_seen_at: nowIso,
            })
            .eq("id", existing?.id ?? "")
            .eq("user_id", student.userId);
        })
      );
    }
  }

  // الإجمالي مجموع درجات الأسئلة، مش عددها — والصف اللي مفيش له درجة = ١.
  const totalMarks = key.reduce(
    (sum, item) => sum + (typeof item.marks === "number" && item.marks > 0 ? item.marks : 1),
    0
  );

  return Response.json({
    ok: true,
    late,
    score,
    total: totalMarks,
    mcq_total: mcqTotal,
    mcq_marks: mcqMarks,
    review,
  });
  }
