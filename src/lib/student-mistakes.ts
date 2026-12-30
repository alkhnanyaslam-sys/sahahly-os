import { createHash } from "node:crypto";
import { buildExplanation } from "@/lib/explanation-core";

/**
 * كاتب «أخطائي» الموحّد لكل سطح الطالب بيغلط فيه.
 *
 * قبل كده الكويز وجولة الامتحان بس هما اللي بيكتبوا في student_mistakes،
 * وكل واحد بنسخته: تقييم المدرس بعد الاعتماد، تدريب الوزارة، وكشف
 * البنك كانوا بيضيعوا الغلطة. هنا مكان واحد بيستقبل الغلطات من الكل:
 *
 * - dedupe داخل الدفعة نفسها بـquestion_hash (نفس سؤال مكرر في ورقة
 *   واحدة ما يعملش صفين ولا يفشل الإدخال كله).
 * - صف موجود أصلًا ما بيتكررش: unique(user_id, question_hash) هو
 *   الحارس، والتحديث بيجدّد الشرح/الصح/الاختيارات لآخر نسخة شافها
 *   الطالب (شرح قديم فارغ ما يفضلش لازق في الكارت).
 * - أوضاع العدّ:
 *   bump     تسليم مرة واحدة (كويز/جولة/اعتماد تقييم): times_wrong+1.
 *   resurface كشف قابل للتكرار (بنك/وزارة): يرجّع الكارت للمراجعة
 *            فورًا من غير ما ضغطة متكررة تضخّم العدّاد.
 *   ensure   إصلاح رجعي (تقييم معتمد قبل الميزة): يضيف الناقص بس،
 *            وفتح الصفحة تاني ما يزوّدش حاجة.
 * - التفسير اللي بيتحفظ هو نفسه اللي اتعرض للطالب (buildExplanation)،
 *   فكارت المراجعة عمره ما يكون بلا شرح حتى لو صف البنك فارغ.
 *
 * الفشل هنا ما بيوقعش التسليم: بيرجع failed والمسار اللي ناداه
 * بيكمّل نتيجته؛ الإصلاح الرجعي/المحاولة الجاية بيضيف الناقص.
 */

export type MistakeRecordMode = "bump" | "resurface" | "ensure";

export interface MistakeInput {
  subject: string;
  topic?: string | null;
  question: string;
  options?: readonly string[] | null;
  correctIndex?: number | null;
  chosenIndex?: number | null;
  format?: string | null;
  modelAnswer?: string | null;
  scoringPoints?: readonly string[] | null;
  explanation?: string | null;
  answerStatus?: string | null;
}

export interface MistakeRecordResult {
  added: number;
  updated: number;
  failed: number;
}

/** نفس بصمة الصفوف القديمة بالحرف، عشان dedupe يشتغل عليها. */
export function mistakeQuestionHash(question: string): string {
  return createHash("sha256").update(question.trim()).digest("hex");
}

interface PreparedMistake {
  subject: string;
  topic: string | null;
  question: string;
  options: string[];
  correct_index: number | null;
  format: string;
  model_answer: string;
  scoring_points: string[];
  explanation: string;
  answer_status: string | null;
  question_hash: string;
  qualityRank?: number;
}

/** تجهيز + dedupe داخل الدفعة. نقية وقابلة للاختبار. */
export function prepareMistakes(items: readonly MistakeInput[]): PreparedMistake[] {
  const byHash = new Map<string, PreparedMistake>();
  for (const item of items) {
    const question = (item.question ?? "").trim();
    const subject = (item.subject ?? "").trim();
    if (!question || !subject) continue;
    const format = item.format && item.format !== "mcq" ? item.format : "mcq";
    const options = [...(item.options ?? [])];
    const correctIndex =
      format === "mcq" && typeof item.correctIndex === "number" ? item.correctIndex : null;
    // سؤال اختياري بلا مفتاح صحيح معروف ما يدخلش قائمة المراجعة:
    // الكارت هيصحح على لا شيء ويقول للطالب غلط بلا سبب.
    if (format === "mcq" && (correctIndex === null || correctIndex < 0 || correctIndex >= Math.max(options.length, 1))) {
      if (options.length > 0) continue;
      if (correctIndex === null) continue;
    }
    const built = buildExplanation({
      explanation: item.explanation,
      modelAnswer: item.modelAnswer,
      options,
      correctIndex,
      chosenIndex: item.chosenIndex,
      topic: item.topic,
      subject,
      format,
    });
    const explanation = built.text;
    const prepared: PreparedMistake = {
      subject,
      topic: item.topic?.trim() || null,
      question,
      options,
      correct_index: correctIndex,
      format,
      model_answer: (item.modelAnswer ?? "").trim(),
      scoring_points: [...(item.scoringPoints ?? [])],
      explanation,
      answer_status: item.answerStatus ?? null,
      question_hash: mistakeQuestionHash(question),
    };
    const existing = byHash.get(prepared.question_hash);
    // نفس السؤال مرتين في ورقة واحدة: صف واحد، والشرح الكافي يكسب
    // البديل حتى لو البديل أطول حروفًا.
    const qualityRank = built.quality === "adequate" ? 2 : built.quality === "augmented" ? 1 : 0;
    if (
      !existing ||
      qualityRank > (existing.qualityRank ?? 0) ||
      (qualityRank === (existing.qualityRank ?? 0) &&
        prepared.explanation.length > existing.explanation.length)
    ) {
      byHash.set(prepared.question_hash, { ...prepared, qualityRank });
    }
  }
  return [...byHash.values()].map(({ qualityRank: _qualityRank, ...row }) => row);
}

interface ExistingMistake {
  id: string;
  question_hash: string;
  times_wrong: number | null;
  times_right: number | null;
  explanation: string | null;
}

export async function recordStudentMistakes(
  // eslint-disable-next-line
  admin: any,
  userId: string,
  items: readonly MistakeInput[],
  mode: MistakeRecordMode
): Promise<MistakeRecordResult> {
  const prepared = prepareMistakes(items);
  const result: MistakeRecordResult = { added: 0, updated: 0, failed: 0 };
  if (prepared.length === 0) return result;

  const nowIso = new Date().toISOString();
  const { data: existingRows, error: readError } = await admin
    .from("student_mistakes")
    .select("id, question_hash, times_wrong, times_right, explanation")
    .eq("user_id", userId)
    .in("question_hash", prepared.map((row) => row.question_hash));
  if (readError) {
    console.error("recordStudentMistakes: read failed", readError);
    return { added: 0, updated: 0, failed: prepared.length };
  }
  const existingByHash = new Map<string, ExistingMistake>(
    ((existingRows ?? []) as ExistingMistake[]).map((row) => [row.question_hash, row])
  );

  await Promise.all(
    prepared.map(async (row) => {
      const existing = existingByHash.get(row.question_hash);
      if (!existing) {
        const { error } = await admin.from("student_mistakes").insert({
          user_id: userId,
          ...row,
          last_wrong_at: nowIso,
          last_seen_at: nowIso,
        });
        if (!error) {
          result.added += 1;
          return;
        }
        // سباق إدخال متزامن على نفس البصمة: الصف بقى موجود، فده
        // تحديث مش فشل — بنعيد قراءته ونطبق وضع العدّ عليه.
        const { data: raced } = await admin
          .from("student_mistakes")
          .select("id, question_hash, times_wrong, times_right, explanation")
          .eq("user_id", userId)
          .eq("question_hash", row.question_hash)
          .maybeSingle();
        if (!raced) {
          console.error("recordStudentMistakes: insert failed", error);
          result.failed += 1;
          return;
        }
        existingByHash.set(row.question_hash, raced as ExistingMistake);
      }

      const current = existingByHash.get(row.question_hash) as ExistingMistake;
      const refresh = {
        subject: row.subject,
        topic: row.topic,
        question: row.question,
        options: row.options,
        correct_index: row.correct_index,
        format: row.format,
        model_answer: row.model_answer,
        scoring_points: row.scoring_points,
        // شرح أطول/أكمل يكسب؛ شرح قصير جديد ما يدهسش شرحًا كاملًا محفوظًا.
        explanation:
          row.explanation.length >= (current.explanation ?? "").trim().length
            ? row.explanation
            : current.explanation,
        answer_status: row.answer_status,
      };
      const update =
        mode === "bump"
          ? {
              ...refresh,
              times_wrong: (current.times_wrong ?? 0) + 1,
              // نفس سلّم المراجعة: غلطة جديدة تنزّل درجة، والتكرار
              // المتتالي يرجّع للأولى.
              times_right:
                (current.times_wrong ?? 0) > 0
                  ? 0
                  : Math.max(0, (current.times_right ?? 0) - 1),
              last_wrong_at: nowIso,
              last_seen_at: nowIso,
            }
          : mode === "resurface"
            ? { ...refresh, times_right: 0, last_wrong_at: nowIso, last_seen_at: nowIso }
            : refresh;
      const { error } = await admin
        .from("student_mistakes")
        .update(update)
        .eq("id", current.id)
        .eq("user_id", userId);
      if (error) {
        console.error("recordStudentMistakes: update failed", error);
        result.failed += 1;
      } else {
        result.updated += 1;
      }
    })
  );

  return result;
}
