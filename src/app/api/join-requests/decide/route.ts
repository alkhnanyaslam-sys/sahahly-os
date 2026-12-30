import { z } from "zod";
import { teacherNotificationTitle } from "@/lib/notification-copy";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import { generateStudentCode } from "@/lib/student-code";
import { limitsFor } from "@/lib/plan-limits";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    request_id: z.string().uuid("البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني."),
    action: z.enum(["approve", "reject"]),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.action !== "reject" || Boolean(v.reason && v.reason.length >= 3), {
    message: "اكتب سبب الرفض عشان الطالب يعرف.",
    path: ["reason"],
  });

/** قرار المدرس على طلب تقديم: قبول بيعمل صف طالب بكود، ورفض بسبب مكتوب. */
export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("students.manage");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }
  const { request_id, action, reason } = parsed.data;
  const admin = createAdminClient();
  // الجدولين دول لسه مش في الأنواع المولّدة من Supabase، فبنكتب عليهم بصلاحية السيرفر.
  const requests = admin.from("enrollment_requests") as any;

  const { data: row } = await requests
    .select("id, teacher_id, group_id, full_name, student_phone, parent_phone, status, portal_user_id")
    .eq("id", request_id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  if (!row) return Response.json({ error: "مفيش طلب بالبيانات دي." }, { status: 404 });
  if (row.status !== "pending") {
    return Response.json({ error: "الطلب ده اتقرر فيه خلاص." }, { status: 409 });
  }

  const now = new Date().toISOString();

  if (action === "reject") {
    const { data: claimed, error } = await requests
      .update({ status: "rejected", decision_note: reason ?? null, decided_at: now })
      .eq("id", row.id).eq("status", "pending").select("id");
    if (error) return Response.json({ error: "مقدرناش نسجّل الرفض. جرّب تاني." }, { status: 500 });
    if (!claimed?.length) return Response.json({ error: "الطلب ده اتقرر فيه خلاص." }, { status: 409 });
    return Response.json({ ok: true, action });
  }

  // حد الباقة قبل القبول، والمطالبة الذرية بالطلب قبل إنشاء الطالب:
  // قراران متزامنان كانوا بيخلقوا طالبين مكررين لنفس الطلب.
  const { data: teacherRow } = await admin.from("teachers").select("plan").eq("id", auth.teacherId).maybeSingle();
  const limits = limitsFor(teacherRow?.plan as string | null);
  if (limits.maxActiveStudents !== null) {
    const { count } = await admin.from("students").select("id", { count: "exact", head: true })
      .eq("teacher_id", auth.teacherId).eq("is_active", true);
    if ((count ?? 0) >= limits.maxActiveStudents) {
      return Response.json({ error: `وصلت لحد باقتك: ${limits.maxActiveStudents} طالب نشط. رقّي الباقة أو وقّف طلاب قدام.` }, { status: 403 });
    }
  }
  const { data: claimed, error: claimError } = await requests
    .update({ status: "approved", decision_note: null, decided_at: now })
    .eq("id", row.id).eq("status", "pending").select("id");
  if (claimError) return Response.json({ error: "مقدرناش نسجّل القبول. جرّب تاني." }, { status: 500 });
  if (!claimed?.length) return Response.json({ error: "الطلب ده اتقرر فيه خلاص." }, { status: 409 });

  let created = false;
  let studentCode = "";
  for (let attempt = 0; attempt < 6 && !created; attempt += 1) {
    studentCode = generateStudentCode();
    const { error } = await (admin as any).from("students").insert({
      teacher_id: auth.teacherId,
      group_id: row.group_id,
      portal_user_id: row.portal_user_id ?? null,
      student_code: studentCode,
      name: row.full_name,
      student_phone: row.student_phone,
      parent_phone: row.parent_phone,
      is_active: true,
    });
    if (!error) created = true;
  }

  if (!created) {
    // رجّع الطلب معلّقًا عشان القرار يتعاد، بدل قبول بلا طالب.
    await requests.update({ status: "pending", decided_at: null }).eq("id", row.id);
    return Response.json({ error: "مقدرناش نضيف الطالب. جرّب تاني." }, { status: 500 });
  }

  if (row.portal_user_id) {
    const [{ data: teacher }, { data: group }] = await Promise.all([
      admin.from("teachers").select("name, subject").eq("id", auth.teacherId).maybeSingle(),
      row.group_id ? admin.from("groups").select("name").eq("id", row.group_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    await (admin as any).from("notifications").insert({
      teacher_id: auth.teacherId,
      title: teacherNotificationTitle({ teacherName: teacher?.name, subject: teacher?.subject, groupName: group?.name, kind: "group" }),
      body: `${teacher?.name ?? "مدرسك"} — ${teacher?.subject ?? "المادة"} — ${group?.name ?? "مجموعتك"}. كودك عند المدرس: ${studentCode}`,
      audience: "group", group_id: row.group_id, audience_user_id: row.portal_user_id,
      kind: "group_joined", action_url: "/student/profile",
      dedupe_key: `group-joined:${row.id}`,
    });
  }
  return Response.json({ ok: true, action, student_code: studentCode });
}
