import { notificationsForStudent } from "@/lib/notifications";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  let student;
  try { student = await requireApiStudent(); }
  catch (error) { return studentAuthErrorResponse(error) ?? Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 }); }
  const items = await notificationsForStudent(student.userId).catch(() => []);
  return Response.json({ ok: true, items: items.filter((item) => !item.readAt).slice(0, 10) });
}
