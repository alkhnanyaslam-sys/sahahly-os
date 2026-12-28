import { createAdminClient } from "@/lib/supabase/server";
import { limitsFor } from "@/lib/plan-limits";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, studentSchema, uuidSchema } from "@/lib/validation";
import { normalizeEgyptPhone } from "@/lib/utils";
import { generateStudentCode } from "@/lib/student-code";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_CODE_ATTEMPTS = 8;

/**
 * إدارة طلاب المدرس (كل العمليات مقيّدة بـ teacher_id الخاص بالمستخدم الحالي):
 * - POST: إضافة طالب. إن لم يُرسل student_code يُولَّد كود فريد تلقائيًا.
 * - PATCH: تعديل بيانات طالب (يتطلب id في الطلب).
 * - DELETE: إيقاف تفعيل طالب (?id=...) بدل حذفه، للحفاظ على سجلات الحضور والدرجات.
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

const STUDENT_COLUMNS =
  "id, name, student_code, group_id, student_phone, parent_phone, is_active";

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

  const parsed = studentSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const input = parsed.data;
  const parentPhone = normalizeEgyptPhone(input.parent_phone);
  if (!parentPhone) {
    return Response.json({ error: "رقم ولي الأمر مش صح. اكتبه بالأرقام زي 01012345678." }, { status: 400 });
  }

  const studentPhone = input.student_phone
    ? normalizeEgyptPhone(input.student_phone)
    : null;
  if (input.student_phone && !studentPhone) {
    return Response.json({ error: "رقم الطالب مش صح. اكتبه بالأرقام زي 01012345678." }, { status: 400 });
  }

  const admin = createAdminClient();

  if (input.group_id) {
    const { data: group } = await admin
      .from("groups")
      .select("id")
      .eq("id", input.group_id)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle();

    if (!group) {
      return Response.json({ error: "المجموعة دي مش موجودة." }, { status: 404 });
    }
  }

  // فرض حد الباقة: نفس الرقم اللي مكتوب على صفحة الأسعار.
  // الطلاب النشطين بس هما اللي بيتحسبوا.
  if (input.is_active !== false) {
    const { data: teacherRow } = await admin
      .from("teachers")
      .select("plan")
      .eq("id", auth.teacherId)
      .maybeSingle();

    const limits = limitsFor(teacherRow?.plan as string | null);

    if (limits.maxActiveStudents !== null) {
      const { count } = await admin
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("teacher_id", auth.teacherId)
        .eq("is_active", true);

      if ((count ?? 0) >= limits.maxActiveStudents) {
        return Response.json(
          {
            error: `وصلت لحد باقتك: ${limits.maxActiveStudents} طالب نشط. لو محتاج أكتر، رقّي الباقة من صفحة الأسعار أو كلّمنا على واتساب.`,
          },
          { status: 403 }
        );
      }
    }
  }

  const providedCode = input.student_code?.trim() || null;

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
    const code = providedCode ?? generateStudentCode();

    const { data, error } = await admin
      .from("students")
      .insert({
        teacher_id: auth.teacherId,
        group_id: input.group_id ?? null,
        student_code: code,
        name: input.name,
        student_phone: studentPhone,
        parent_phone: parentPhone,
        is_active: input.is_active,
      })
      .select(STUDENT_COLUMNS)
      .single();

    if (!error && data) {
      return Response.json({ ok: true, student: data }, { status: 201 });
    }

    const isDuplicate = error?.code === "23505";
    if (isDuplicate && providedCode) {
      return Response.json(
        { error: "الكود ده مستخدم قبل كده. اختار كود تاني." },
        { status: 409 }
      );
    }
    if (!isDuplicate) {
      return Response.json({ error: "مقدرناش نضيف الطالب. جرّب تاني." }, { status: 500 });
    }
  }

  return Response.json(
    { error: "مقدرناش نطلع كود جديد للطالب. جرّب تاني." },
    { status: 500 }
  );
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
    return Response.json({ error: "الطالب مش مظبوط. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }

  const parsed = studentSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const input = parsed.data;
  const parentPhone = normalizeEgyptPhone(input.parent_phone);
  if (!parentPhone) {
    return Response.json({ error: "رقم ولي الأمر مش صح. اكتبه بالأرقام زي 01012345678." }, { status: 400 });
  }

  const studentPhone = input.student_phone
    ? normalizeEgyptPhone(input.student_phone)
    : null;
  if (input.student_phone && !studentPhone) {
    return Response.json({ error: "رقم الطالب مش صح. اكتبه بالأرقام زي 01012345678." }, { status: 400 });
  }

  const admin = createAdminClient();

  if (input.group_id) {
    const { data: group } = await admin
      .from("groups")
      .select("id")
      .eq("id", input.group_id)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle();

    if (!group) {
      return Response.json({ error: "المجموعة دي مش موجودة." }, { status: 404 });
    }
  }

  // إعادة التفعيل بتعدي على حد الباقة زي الإضافة بالحرف، وإلا الإيقاف
  // وإعادة التفعيل يبقوا باب خلفي فوق الحد.
  if (input.is_active !== false) {
    const { data: current } = await admin
      .from("students").select("is_active").eq("id", idCheck.data).eq("teacher_id", auth.teacherId).maybeSingle();
    if (current && !current.is_active) {
      const { data: teacherRow } = await admin.from("teachers").select("plan").eq("id", auth.teacherId).maybeSingle();
      const limits = limitsFor(teacherRow?.plan as string | null);
      if (limits.maxActiveStudents !== null) {
        const { count } = await admin.from("students").select("id", { count: "exact", head: true })
          .eq("teacher_id", auth.teacherId).eq("is_active", true);
        if ((count ?? 0) >= limits.maxActiveStudents) {
          return Response.json({ error: `وصلت لحد باقتك: ${limits.maxActiveStudents} طالب نشط. لو محتاج أكتر، رقّي الباقة من صفحة الأسعار أو كلّمنا على واتساب.` }, { status: 403 });
        }
      }
    }
  }

  const update: Record<string, unknown> = {
    name: input.name,
    group_id: input.group_id ?? null,
    student_phone: studentPhone,
    parent_phone: parentPhone,
    is_active: input.is_active,
  };
  if (input.student_code?.trim()) {
    update.student_code = input.student_code.trim();
  }

  const { data, error } = await admin
    .from("students")
    .update(update)
    .eq("id", idCheck.data)
    .eq("teacher_id", auth.teacherId)
    .select(STUDENT_COLUMNS)
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      return Response.json(
        { error: "الكود ده مستخدم قبل كده. اختار كود تاني." },
        { status: 409 }
      );
    }
    return Response.json({ error: "مقدرناش نعدّل بيانات الطالب. جرّب تاني." }, { status: 500 });
  }

  if (!data) {
    return Response.json({ error: "مفيش طالب بالبيانات دي." }, { status: 404 });
  }

  return Response.json({ ok: true, student: data }, { status: 200 });
}

export async function DELETE(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  const idCheck = uuidSchema.safeParse(new URL(request.url).searchParams.get("id"));
  if (!idCheck.success) {
    return Response.json({ error: "الطالب مش مظبوط. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("students")
    .update({ is_active: false })
    .eq("id", idCheck.data)
    .eq("teacher_id", auth.teacherId)
    .select("id")
    .maybeSingle();

  if (error) {
    return Response.json({ error: "مقدرناش نوقف الطالب. جرّب تاني." }, { status: 500 });
  }

  if (!data) {
    return Response.json({ error: "مفيش طالب بالبيانات دي." }, { status: 404 });
  }

  return Response.json({ ok: true }, { status: 200 });
}
