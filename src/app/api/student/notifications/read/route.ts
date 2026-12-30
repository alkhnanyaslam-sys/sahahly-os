import { markAllReadForStudent, markNotificationsReadForStudent } from "@/lib/notifications";
import { studentAuthErrorResponse, requireApiStudent } from "@/lib/student-auth";

export const runtime = "nodejs";

/** يعلّم إشعارات الطالب كمقروءة عند فتح القائمة. */
export async function POST(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }
  const body = await request.json().catch(() => null) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string").slice(0, 50) : [];
  const marked = ids.length
    ? await markNotificationsReadForStudent(student.userId, ids)
    : await markAllReadForStudent(student.userId);
  if (!marked) {
    return Response.json({ error: "مقدرناش نعلّم الإشعارات كمقروءة. جرّب تاني." }, { status: 500 });
  }
  return Response.json({ ok: true });
}
