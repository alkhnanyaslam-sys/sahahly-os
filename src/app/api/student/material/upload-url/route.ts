import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { packageAllowed, packageOffMessage } from "@/lib/packages";
import { createUploadTicket } from "@/lib/storage-upload";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";

const MAX_BYTES = 15 * 1024 * 1024;
// حد إصدار روابط الرفع لكل طالب في اليوم. حد الملفات المكتملة أصلًا
// 3 في اليوم + حدود الباقة الشهرية في خطوة الإكمال، لكن من غير حد هنا
// كان الطالب يقدر يفتح روابط موقّعة بلا نهاية ويملى التخزين بملفات
// يتيمة (15 ميجا للرابط) من غير ما يكمل أي رفع. 12 = 3 ملفات شرعية
// × 4 محاولات إعادة عند وقعة شبكة.
const DAILY_UPLOAD_TICKETS = 12;
const BUCKET = "student-material";

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * الخطوة الأولى من الرفع: السيرفر بيفتح رابطًا موقّعًا والمتصفح بيرفع عليه.
 * الملف مابيعديش من الدالة، فالحد 4.5 ميجابايت بتاع Vercel مالوش علاقة بالملف
 * خالص - وده الفرق بين رفع 15 ميجا ورفض كل حاجة فوق 4.5.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  const body = (await request.json().catch(() => null)) as { size?: unknown; kind?: unknown } | null;
  const size = typeof body?.size === "number" ? body.size : null;
  // الصورة بتاخد امتدادها من النوع اللي العميل بيقوله؛ المحتوى نفسه بيتفحص
  // في الخطوة التانية، فالامتداد هنا للتنظيم بس.
  const kind = body?.kind === "image" ? "image" : "pdf";
  if (size === null || size <= 0) {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  if (size > MAX_BYTES) {
    return Response.json({ error: "الملف أكبر من 15 ميجابايت. صغّره وجرّب تاني." }, { status: 413 });
  }

  const plan = await studentPlanFor(student.userId);
  if (!(await packageAllowed("student", plan.plan, student.userId))) {
    return Response.json({ error: packageOffMessage("student", plan.label) }, { status: 403 });
  }

  if (
    !(await allowRequest("student-material-upload-url", student.userId, 86_400, DAILY_UPLOAD_TICKETS))
  ) {
    return Response.json(
      { error: `وصلت لحد محاولات الرفع اليومي (${DAILY_UPLOAD_TICKETS}). جرّب بكرة.` },
      { status: 429 }
    );
  }

  const admin = createAdminClient();
  const path = `${student.userId}/${crypto.randomUUID()}.${kind === "image" ? "jpg" : "pdf"}`;
  const ticket = await createUploadTicket(admin, BUCKET, path);
  if (!ticket.ok) {
    return Response.json({ error: "مقدرناش نجهّز الرفع. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true, ...ticket.ticket, max_bytes: MAX_BYTES }, { status: 200 });
}
