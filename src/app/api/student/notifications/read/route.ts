import { markAllReadForStudent } from "@/lib/notifications";
import { studentAuthErrorResponse, requireApiStudent } from "@/lib/student-auth";

export const runtime = "nodejs";

/** يعلّم إشعارات الطالب كمقروءة عند فتح القائمة. */
export async function POST() {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }
  await markAllReadForStudent(student.userId);
  return Response.json({ ok: true });
}
