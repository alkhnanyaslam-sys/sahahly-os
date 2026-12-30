import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { firstZodError } from "@/lib/validation";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { getStudentContext } from "@/lib/student-auth";

export const runtime = "nodejs";

/**
 * طلب تقديم من لينك المجموعة. الصفحة عامة، فالتحقق هنا هو الحماية:
 * التوكن هو اللي بيحدد المدرس والمجموعة، ومفيش أي بيانات بتتكتب غير في
 * جدول الطلبات، والمدرس هو اللي بيقبل أو يرفض بعدها.
 */
const bodySchema = z.object({
  full_name: z.string().trim().min(3, "اكتب اسمك بالكامل.").max(80),
  student_phone: z.string().trim().max(20).optional(),
  parent_phone: z.string().trim().min(8, "رقم ولي الأمر ناقص.").max(20),
  grade: z.string().trim().max(40).optional(),
  note: z.string().trim().max(300).optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // إدخال عام بلا حساب: حد المعدل هو اللي بيمنع إغراق طلبات الانضمام.
  if (!(await allowRequest("join-request", clientKey(request), 3600, 20))) {
    return Response.json({ error: "كترت المحاولات. استنى شوية وجرّب تاني." }, { status: 429 });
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

  const admin = createAdminClient();
  const invites = admin.from("group_invites") as any;
  const requests = admin.from("enrollment_requests") as any;
  const { data: invite } = await invites
    .select("id, teacher_id, group_id, is_open, expires_at")
    .eq("token", token)
    .maybeSingle();

  if (!invite) {
    return Response.json({ error: "اللينك ده مش شغال. خد لينك جديد من المدرس." }, { status: 404 });
  }
  if (!invite.is_open) {
    return Response.json({ error: "التقديم على المجموعة دي مقفول دلوقتي." }, { status: 409 });
  }
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    return Response.json({ error: "اللينك ده انتهت مدته. خد لينك جديد من المدرس." }, { status: 410 });
  }

  const input = parsed.data;
  const student = await getStudentContext().catch(() => null);
  if (student) {
    const { data: member } = await admin.from("students")
      .select("student_code, is_active")
      .eq("portal_user_id", student.userId)
      .eq("teacher_id", invite.teacher_id)
      .eq("group_id", invite.group_id)
      .maybeSingle();
    if (member) {
      return Response.json({ ok: true, alreadyMember: true, student_code: member.student_code,
        message: `انت بالفعل في المجموعة دي. كودك عند المدرس: ${member.student_code}` });
    }
    const { data: pending } = await requests.select("id")
      .eq("portal_user_id", student.userId).eq("teacher_id", invite.teacher_id)
      .eq("group_id", invite.group_id).eq("status", "pending").maybeSingle();
    if (pending) return Response.json({ ok: true, alreadyPending: true, message: "طلبك وصل قبل كده ولسه عند المدرس." });
  }
  const { error } = await requests.insert({
    portal_user_id: student?.userId ?? null,
    invite_id: invite.id,
    teacher_id: invite.teacher_id,
    group_id: invite.group_id,
    full_name: input.full_name,
    student_phone: input.student_phone || null,
    parent_phone: input.parent_phone,
    grade: input.grade || null,
    note: input.note || null,
    status: "pending",
  });

  if (error) {
    return Response.json({ error: "مقدرناش نسجّل الطلب. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true }, { status: 201 });
}
