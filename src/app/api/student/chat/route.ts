import { z } from "zod";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { answerStudentChat } from "@/lib/student-chat";
import {
  CHAT_MAX_MESSAGE,
  CHAT_MIN_MESSAGE,
  sanitizeChatMessage,
} from "@/lib/student-chat-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * مساعد مذاكرة الطالب: استرجاع من بنك الأسئلة المتحقق أولًا.
 * المصادقة والصلاحية والبوابات كلها خادمية؛ الواجهة ما بتحملش أسرار
 * ولا بتقرر إيه يظهر. حدود المعدل لكل طالب: 12 رسالة/دقيقة و200/يوم
 * في قاعدة البيانات، وطبقة ذاكرة instance فوقها عشان عدّاد القاعدة
 * الفاشل-مفتوح ما يبقاش الباب الوحيد.
 */

const bodySchema = z.object({
  message: z.string().min(1).max(CHAT_MAX_MESSAGE * 2),
  subject: z.string().trim().min(2).max(100).optional(),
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
  const [perMinute, perDay] = await Promise.all([
    allowRequest("student-chat-minute", student.userId, 60, 12),
    allowRequest("student-chat-day", student.userId, 86_400, 200),
  ]);
  if (!perMinute || !perDay) {
    return Response.json(
      { error: "وصلت لحد الرسائل المسموح دلوقتي. جرّب بعد شوية." },
      { status: 429 }
    );
  }

  const started = Date.now();
  try {
    const result = await answerStudentChat({
      userId: student.userId,
      email: student.email,
      message,
      subject: parsed.data.subject ?? null,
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
        ...(result.outcome === "profile_incomplete"
          ? { complete_at: "/student/track" }
          : {}),
      },
      { status }
    );
  } catch {
    // بوابة مصدر/قاعدة وقعت: قفل صريح، مش إجابة من الذاكرة.
    return Response.json(
      { error: "المساعد مش متاح دلوقتي. جرّب تاني بعد شوية." },
      { status: 503 }
    );
  }
}
