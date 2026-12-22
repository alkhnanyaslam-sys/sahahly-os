import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { packageAllowed, packageOffMessage } from "@/lib/packages";
import { buildStudyPlan } from "@/lib/study-plan";
import { firstZodError } from "@/lib/validation";
import { assertSubjectAllowed, subjectGuardResponse } from "@/lib/student-personalization";

export const runtime = "nodejs";

const bodySchema = z.object({
  subject: z.string().trim().min(2).max(100),
  exam_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "التاريخ مش مظبوط."),
  material_id: z.string().uuid().optional(),
});

/** إنشاء خطة مذاكرة لما قبل الامتحان، بحد الباقة. */
export async function POST(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const guard = await assertSubjectAllowed(student.userId, parsed.data.subject);
  if (!guard.allowed) return subjectGuardResponse(guard);

  const plan = await studentPlanFor(student.userId);
  if (!(await packageAllowed("student", plan.plan, student.userId))) {
    return Response.json({ error: packageOffMessage("student", plan.label) }, { status: 403 });
  }

  const examDate = new Date(`${parsed.data.exam_on}T00:00:00Z`);
  const today = new Date();
  const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (Number.isNaN(examDate.getTime()) || examDate < todayUtc) {
    return Response.json({ error: "اختار تاريخ امتحان في المستقبل." }, { status: 422 });
  }

  const admin = createAdminClient();

  // الحد: المجانية خطة تجريبية واحدة، والمذاكرة الذكية 3 في الشهر، والمعسكر بلا حد.
  if (plan.limits.studyPlansPerMonth !== null) {
    const monthly = plan.plan !== "free";
    const since = new Date();
    if (monthly) {
      since.setUTCDate(1);
      since.setUTCHours(0, 0, 0, 0);
    } else {
      since.setTime(0);
    }
    const { count } = await admin
      .from("study_plans")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .gte("created_at", since.toISOString());

    if ((count ?? 0) >= plan.limits.studyPlansPerMonth) {
      return Response.json(
        {
          error: monthly
            ? `وصلت لحد ${plan.label}: ${plan.limits.studyPlansPerMonth} خطط مذاكرة في الشهر، وعملت ${count} خلاص. الخطط بتتجدد أول الشهر الجاي، أو رقّي باقتك.`
            : `خطتك التجريبية المجانية اتستخدمت. المذاكرة الذكية بتفتح 3 خطط في الشهر، ومعسكر التفوق بيفتحها بلا حد.`,
        },
        { status: 429 }
      );
    }
  }

  // أجزاء المادة المختارة، أو كل مواد الطالب لو مختارش ملف.
  let query = admin
    .from("student_materials")
    .select("id, file_name, summary, extracted_text")
    .eq("user_id", student.userId);
  if (parsed.data.material_id) query = query.eq("id", parsed.data.material_id);
  const { data: materials } = await query.limit(10);

  const sections: string[] = [];
  for (const material of (materials ?? []) as { file_name: string; summary: string | null; extracted_text: string | null }[]) {
    const text = (material.summary ?? material.extracted_text ?? "").trim();
    if (text.length < 100) continue;
    const chunks = Math.min(4, Math.max(1, Math.ceil(text.length / 1500)));
    for (let index = 0; index < chunks; index += 1) {
      sections.push(`${material.file_name} — جزء ${index + 1}`);
    }
  }

  const days = buildStudyPlan({
    examOn: parsed.data.exam_on,
    subject: parsed.data.subject,
    sections,
  });
  if (days.length === 0) {
    return Response.json({ error: "مقدرناش نبني خطة بالتاريخ ده." }, { status: 422 });
  }

  // eslint-disable-next-line
  const plans = admin.from("study_plans") as any;
  const { data: row, error } = await plans
    .insert({
      user_id: student.userId,
      subject: parsed.data.subject,
      exam_on: parsed.data.exam_on,
      material_id: parsed.data.material_id ?? null,
      days,
    })
    .select("id")
    .single();

  const planId = (row as { id?: string } | null)?.id;
  if (error || !planId) return Response.json({ error: "مقدرناش نحفظ الخطة." }, { status: 500 });

  return Response.json({ ok: true, plan_id: planId, days });
}
