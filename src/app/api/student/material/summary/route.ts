import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { summarizeMaterial } from "@/lib/gemini";
import { aiErrorCode, logAiError } from "@/lib/ai-errors";

export const runtime = "nodejs";
export const maxDuration = 60;

const DAILY_GENERATIONS = 5;

const bodySchema = z.object({ material_id: z.string().uuid() });

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  if (!(await allowRequest("student-material-summary", student.userId, 86_400, DAILY_GENERATIONS))) {
    return Response.json(
      { error: `الحد اليومي ${DAILY_GENERATIONS} ملخصات. جرّب بكرة.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني." }, { status: 400 });

  const admin = createAdminClient();
  const { data: row } = await admin
    .from("student_materials")
    .select("id, extracted_text, text_truncated, text_state")
    .eq("id", parsed.data.material_id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (!row) return Response.json({ error: "الملف ده مش موجود." }, { status: 404 });
  if (row.text_state !== "ok" || !row.extracted_text) {
    return Response.json(
      { error: "الملف ده مش مقروء، فمفيش ملخص منه. ارفع نسخة أوضح." },
      { status: 422 }
    );
  }

  try {
    const materialId = String(row.id);
    const summary = await summarizeMaterial({
      text: row.extracted_text,
      truncated: Boolean(row.text_truncated),
    });

    await admin
      .from("student_materials")
      .update({ summary: JSON.stringify(summary) })
      .eq("id", materialId)
      .eq("user_id", student.userId);

    return Response.json({ ok: true, summary });
  } catch (error) {
    logAiError("material-summary", error);
    return Response.json(
      { error: "مقدرناش نعمل الملخص. جرّب تاني.", code: aiErrorCode(error) },
      { status: 502 }
    );
  }
}
