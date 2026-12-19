import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";

export const runtime = "nodejs";

/** باقة الطالب وحدودها، عشان الشاشة تعرض نفس الأرقام اللي السيرفر بيفرضها. */
export async function GET() {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  const plan = await studentPlanFor(student.userId);
  return Response.json({
    plan: plan.plan,
    label: plan.label,
    limits: plan.limits,
  });
}
