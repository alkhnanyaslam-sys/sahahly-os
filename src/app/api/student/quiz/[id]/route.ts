import { createHash } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";

export const runtime = "nodejs";

const GRACE_MS = 15_000;

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({
    action: z.literal("self-mark"),
    question_id: z.number().int().min(1),
    missed: z.array(z.number().int().min(0).max(20)).max(20),
  }),
  z.object({
    action: z.literal("submit"),
    // اختيار من متعدد = رقم الخيار، والسؤال المكتوب = نص إجابة الطالب.
    answers: z.record(z.string(), z.union([z.number().int().min(0).max(3), z.string().max(5000)])),
  }),
]);

interface PublicQuestion {
  id: number;
  format?: string;
  question: string;
  options: string[];
}
interface AnswerKeyItem {
  id: number;
  format?: string;
  correct_index: number | null;
  explanation: string;
  model_answer?: string;
  scoring_points?: string[];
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
    return Response.json({ error: "طلب غير مسموح." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return Response.json({ error: "معرّف غير صالح." }, { status: 400 });
  }

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "تعذر التحقق من الهوية." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "البيانات غير صالحة." }, { status: 400 });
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
    return Response.json({ error: "الكويز غير موجود." }, { status: 404 });
  }

  const limitMs = session.time_limit_minutes * 60_000;

  if (parsed.data.action === "start") {
    if (session.status === "ready") {
      const startedAt = new Date().toISOString();
      const { error } = await admin
        .from("quiz_sessions")
        .update({ status: "in_progress", started_at: startedAt })
        .eq("id", session.id)
        .eq("status", "ready");
      if (error) {
        return Response.json({ error: "تعذر بدء الكويز." }, { status: 500 });
      }
      return Response.json({
        ok: true,
        questions: session.questions as PublicQuestion[],
        remaining_ms: limitMs,
        subject: session.subject,
        topic: session.topic,
      });
    }

    if (session.status === "in_progress" && session.started_at) {
      const remaining = new Date(session.started_at).getTime() + limitMs - Date.now();
      return Response.json({
        ok: true,
        questions: session.questions as PublicQuestion[],
        remaining_ms: Math.max(0, remaining),
        subject: session.subject,
        topic: session.topic,
      });
    }

    return Response.json(
      { error: "لا يمكن بدء هذا الكويز.", status: session.status },
      { status: 409 }
    );
  }

  // تقييم الطالب لنفسه في سؤال مكتوب: يُحفظ مع إجاباته في نفس الصف.
  if (parsed.data.action === "self-mark") {
    const { data: row } = await admin
      .from("quiz_sessions")
      .select("answers")
      .eq("id", session.id)
      .eq("user_id", student.userId)
      .maybeSingle();

    const existing = (row?.answers ?? {}) as Record<string, number | string>;
    const key = `self:${parsed.data.question_id}`;
    const { error: markError } = await admin
      .from("quiz_sessions")
      .update({ answers: { ...existing, [key]: JSON.stringify(parsed.data.missed) } })
      .eq("id", session.id)
      .eq("user_id", student.userId);

    if (markError) {
      return Response.json({ error: "تعذر حفظ التقييم." }, { status: 500 });
    }
    return Response.json({ ok: true, missed: parsed.data.missed });
  }

  // submit
  if (session.status !== "in_progress" || !session.started_at) {
    return Response.json({ error: "لا يمكن تسليم هذا الكويز.", status: session.status }, { status: 409 });
  }

  const deadline = new Date(session.started_at).getTime() + limitMs;
  const late = Date.now() > deadline + GRACE_MS;

  const { data: keyRow } = await admin
    .from("quiz_answer_keys")
    .select("answer_key")
    .eq("session_id", session.id)
    .maybeSingle();

  if (!keyRow) {
    return Response.json({ error: "تعذر تصحيح الكويز." }, { status: 500 });
  }

  const key = keyRow.answer_key as AnswerKeyItem[];
  const answers = parsed.data.answers;

  let score = 0;
  let mcqTotal = 0;
  const review = key.map((item) => {
    const chosen = answers[String(item.id)];
    const isMcq = (item.format ?? "mcq") === "mcq";
    if (isMcq) mcqTotal += 1;
    const correct = isMcq && chosen === item.correct_index;
    if (correct) score += 1;
    return {
      id: item.id,
      format: item.format ?? "mcq",
      chosen: typeof chosen === "number" ? chosen : null,
      written: typeof chosen === "string" ? chosen : null,
      correct_index: item.correct_index,
      is_correct: isMcq ? correct : null,
      explanation: item.explanation,
      model_answer: item.model_answer ?? "",
      scoring_points: item.scoring_points ?? [],
    };
  });

  const { error: updateError } = await admin
    .from("quiz_sessions")
    .update({
      status: late ? "expired" : "submitted",
      answers,
      score,
      finished_at: new Date().toISOString(),
    })
    .eq("id", session.id)
    .eq("status", "in_progress");

  if (updateError) {
    return Response.json({ error: "تعذر حفظ النتيجة." }, { status: 500 });
  }

  // كل سؤال أخطأ فيه الطالب يدخل قائمة المراجعة فورًا، ثم يتباعد حسب إجاباته.
  const wrongItems = key.filter(
    (item): item is AnswerKeyItem & { correct_index: number } =>
      (item.format ?? "mcq") === "mcq" && answers[String(item.id)] !== item.correct_index
  );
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
          correct_index: item.correct_index,
          explanation: item.explanation ?? "",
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

  return Response.json({
    ok: true,
    late,
    score,
    total: key.length,
    mcq_total: mcqTotal,
    review,
  });
  }
