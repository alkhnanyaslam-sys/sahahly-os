import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";

export const runtime = "nodejs";

const bodySchema = z.object({
  subject: z.string().trim().min(2).max(60),
  exam_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "التاريخ غير صالح."),
});

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function student() {
  try {
    return await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "تعذر التحقق من الهوية." }, { status: 500 });
  }
}

export async function GET() {
  const who = await student();
  if (who instanceof Response) return who;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("student_exam_dates")
    .select("subject, exam_on")
    .eq("user_id", who.userId)
    .order("exam_on", { ascending: true });

  if (error) return Response.json({ error: "تعذر تحميل مواعيد الامتحانات." }, { status: 500 });
  return Response.json({ ok: true, exams: data ?? [] });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "طلب غير مسموح." }, { status: 403 });

  const who = await student();
  if (who instanceof Response) return who;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "البيانات غير صالحة." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from("student_exam_dates").upsert(
    {
      user_id: who.userId,
      subject: parsed.data.subject,
      exam_on: parsed.data.exam_on,
    },
    { onConflict: "user_id,subject,exam_on" }
  );

  if (error) return Response.json({ error: "تعذر حفظ الموعد." }, { status: 500 });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "طلب غير مسموح." }, { status: 403 });

  const who = await student();
  if (who instanceof Response) return who;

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
  const { error } = await admin
    .from("student_exam_dates")
    .delete()
    .eq("user_id", who.userId)
    .eq("subject", parsed.data.subject)
    .eq("exam_on", parsed.data.exam_on);

  if (error) return Response.json({ error: "تعذر حذف الموعد." }, { status: 500 });
  return Response.json({ ok: true });
}
