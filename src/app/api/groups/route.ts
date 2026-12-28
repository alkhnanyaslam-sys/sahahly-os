import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, groupSchema, uuidSchema } from "@/lib/validation";
import {
  guardTeacherSubjectRequest,
  guardTeacherSubjectText,
} from "@/lib/teacher-subject-lock-server";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * إدارة مجموعات المدرس (كل العمليات مقيّدة بـ teacher_id الخاص بالمستخدم الحالي):
 * - POST: إنشاء مجموعة جديدة.
 * - PATCH: تعديل مجموعة (يتطلب id في الطلب).
 * - DELETE: حذف مجموعة (يتطلب id في الرابط ?id=...). الطلاب التابعون لها لا يُحذفون،
 *   بل يصبحون بلا مجموعة.
 * كل العمليات تتطلب صلاحية students.manage.
 */

async function authorize() {
  try {
    return { auth: await requireApiAuth("students.manage"), response: null };
  } catch (error) {
    const response =
      authErrorResponse(error) ??
      Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
    return { auth: null, response };
  }
}

export async function POST(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى. الحساب شغال للقراءة بس، وكلّمنا على واتساب للتجديد." }, { status: 403 });
  }


  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = groupSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  // قفل المادة: المجموعة بلا مادة وصفية وبتتبع مدرسها، فإنشاء مجموعة
  // باسم/صف بيذكر مادة تانية، أو طلب صريح بمادة تانية، بيترفض 403.
  const subjectGuard =
    (await guardTeacherSubjectRequest(auth.teacherId, body as Record<string, unknown>)) ??
    (await guardTeacherSubjectText(
      auth.teacherId,
      `${parsed.data.name} ${parsed.data.grade_level}`,
      "إنشاء مجموعة"
    ));
  if (subjectGuard) return subjectGuard;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("groups")
    .insert({
      teacher_id: auth.teacherId,
      name: parsed.data.name,
      grade_level: parsed.data.grade_level,
      schedule_info: parsed.data.schedule_info || null,
      weekday: parsed.data.weekday ?? null,
      starts_at: parsed.data.starts_at || null,
    })
    .select("id, name, grade_level, schedule_info, weekday, starts_at")
    .single();

  if (error || !data) {
    return Response.json({ error: "مقدرناش نعمل المجموعة. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true, group: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const idCheck = uuidSchema.safeParse(
    typeof body === "object" && body !== null ? (body as { id?: unknown }).id : undefined
  );
  if (!idCheck.success) {
    return Response.json({ error: "المجموعة مش مظبوطة. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }

  const parsed = groupSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: current } = await admin
    .from("groups")
    .select("id, name, grade_level")
    .eq("id", idCheck.data)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();
  if (!current) {
    return Response.json({ error: "مفيش مجموعة بالبيانات دي." }, { status: 404 });
  }

  // اسم/صف تاريخي ثابت ما يمنعش تعديل المواعيد، والجديد بمادة تانية لا.
  const identityChanged =
    parsed.data.name !== String(current.name ?? "").trim() ||
    parsed.data.grade_level !== String(current.grade_level ?? "").trim();
  const subjectGuard =
    (await guardTeacherSubjectRequest(auth.teacherId, body as Record<string, unknown>)) ??
    (identityChanged
      ? await guardTeacherSubjectText(
          auth.teacherId,
          `${parsed.data.name} ${parsed.data.grade_level}`,
          "تعديل مجموعة"
        )
      : null);
  if (subjectGuard) return subjectGuard;

  const { data, error } = await admin
    .from("groups")
    .update({
      name: parsed.data.name,
      grade_level: parsed.data.grade_level,
      schedule_info: parsed.data.schedule_info || null,
      weekday: parsed.data.weekday ?? null,
      starts_at: parsed.data.starts_at || null,
    })
    .eq("id", idCheck.data)
    .eq("teacher_id", auth.teacherId)
    .select("id, name, grade_level, schedule_info, weekday, starts_at")
    .maybeSingle();

  if (error) {
    return Response.json({ error: "مقدرناش نعدّل المجموعة. جرّب تاني." }, { status: 500 });
  }

  if (!data) {
    return Response.json({ error: "مفيش مجموعة بالبيانات دي." }, { status: 404 });
  }

  return Response.json({ ok: true, group: data }, { status: 200 });
}

export async function DELETE(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    new URL(request.url).searchParams
  );
  if (subjectGuard) return subjectGuard;

  const idCheck = uuidSchema.safeParse(new URL(request.url).searchParams.get("id"));
  if (!idCheck.success) {
    return Response.json({ error: "المجموعة مش مظبوطة. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: group } = await admin
    .from("groups")
    .select("id")
    .eq("id", idCheck.data)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  if (!group) {
    return Response.json({ error: "مفيش مجموعة بالبيانات دي." }, { status: 404 });
  }

  const { error: detachError } = await admin
    .from("students")
    .update({ group_id: null })
    .eq("group_id", group.id)
    .eq("teacher_id", auth.teacherId);

  if (detachError) {
    return Response.json({ error: "مقدرناش نفك ارتباط الطلاب بالمجموعة. جرّب تاني." }, { status: 500 });
  }

  const { error: deleteError } = await admin
    .from("groups")
    .delete()
    .eq("id", group.id)
    .eq("teacher_id", auth.teacherId);

  if (deleteError) {
    return Response.json(
      { error: "مقدرناش نحذف المجموعة، ممكن تكون مربوطة بسجلات تانية. شيل الارتباط الأول." },
      { status: 409 }
    );
  }

  return Response.json({ ok: true }, { status: 200 });
}
