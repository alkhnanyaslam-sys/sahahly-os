import { z } from "zod";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { consumePlanQuota } from "@/lib/plan-usage";
import { studentPlanFor } from "@/lib/student-plan";
import { answerStudentChat } from "@/lib/student-chat";
import {
  CHAT_MAX_MESSAGE,
  CHAT_MIN_MESSAGE,
  sanitizeChatMessage,
} from "@/lib/student-chat-core";
import { sanitizeHistory } from "@/lib/chat-agent-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * مساعد مذاكرة الطالب: استرجاع من بنك الأسئلة المتحقق أولًا.
 * المصادقة والصلاحية والبوابات كلها خادمية؛ الواجهة ما بتحملش أسرار
 * ولا بتقرر إيه يظهر. حدود الباقة من plan-limits (يومي وشهري)،
 * وفوقها 12 رسالة/دقيقة ضد الإغراق وطبقة ذاكرة instance عشان عدّاد القاعدة
 * الفاشل-مفتوح ما يبقاش الباب الوحيد.
 */

const bodySchema = z.object({
  message: z.string().min(1).max(CHAT_MAX_MESSAGE * 2),
  subject: z.string().trim().min(2).max(100).optional(),
  history: z.unknown().optional(),
});

// طبقة ذاكرة: آخر طوابع رسائل لكل طالب في الـinstance ده.
const memoryHits = new Map<string, number[]>();
function memoryAllow(userId: string): boolean {
  const now = Date.now();
  const hits = (memoryHits.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 12) {
    memoryHits.set(userId, hits);
    return false;
  }
  hits.push(now);
  memoryHits.set(userId, hits);
  if (memoryHits.size > 5000) memoryHits.clear();
  return true;
}

export async function POST(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json(
      { error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." },
      { status: 500 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: `اكتب سؤالك في ${CHAT_MAX_MESSAGE} حرف كحد أقصى.` },
      { status: 400 }
    );
  }
  const message = sanitizeChatMessage(parsed.data.message);
  if (message.length < CHAT_MIN_MESSAGE) {
    return Response.json({ error: "اكتب سؤال أو اسم درس عشان أقدر أساعدك." }, { status: 400 });
  }

  if (!memoryAllow(student.userId)) {
    return Response.json(
      { error: "رسائل كتير في وقت قصير. استنى دقيقة وجرّب تاني." },
      { status: 429 }
    );
  }
  if (!(await allowRequest("student-chat-minute", student.userId, 60, 12))) {
    return Response.json(
      { error: "رسائل كتير في وقت قصير. استنى دقيقة وجرّب تاني." },
      { status: 429 }
    );
  }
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

  const started = Date.now();
  try {
    const result = await answerStudentChat({
      userId: student.userId,
      email: student.email,
      message,
      subject: parsed.data.subject ?? null,
      history: sanitizeHistory(parsed.data.history),
    });
    // لوج تشغيلي بلا نص رسالة الطالب وبلا بيانات حساسة.
    console.info(
      `[student-chat] ${JSON.stringify({
        outcome: result.outcome,
        grounded: result.grounded,
        simplified: result.simplified,
        subject: result.source?.subject ?? null,
        ms: Date.now() - started,
      })}`
    );
    if (result.outcome === "profile_incomplete" || result.outcome === "out_of_track") {
      await quota.refund();
    }
    const status =
      result.outcome === "profile_incomplete"
        ? 409
        : result.outcome === "out_of_track"
          ? 403
          : 200;
    return Response.json(
      {
        reply: result.reply,
        grounded: result.grounded,
        simplified: result.simplified,
        source: result.source,
        code: result.outcome,
        actions: result.actions ?? [],
        ...(result.outcome === "profile_incomplete"
          ? { complete_at: "/student/track" }
          : {}),
      },
      { status }
    );
  } catch {
    await quota.refund();
    // بوابة مصدر/قاعدة وقعت: قفل صريح، مش إجابة من الذاكرة.
    return Response.json(
      { error: "المساعد مش متاح دلوقتي. جرّب تاني بعد شوية." },
      { status: 503 }
    );
  }
}
