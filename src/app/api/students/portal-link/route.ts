import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { phonesMatchFull } from "@/lib/phones";

export const runtime = "nodejs";

const linkSchema = z.object({
  student_id: uuidSchema,
  portal_user_id: uuidSchema.nullable(),
});

/**
 * ربط حساب البوابة بطالب في الكشف (أو فك الربط).
 * الربط يمتد للطلبات المفتوحة، فالطالب يشوفها فورًا.
 */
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

  const parsed = linkSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { student_id, portal_user_id } = parsed.data;
  const admin = createAdminClient();

  const { data: student } = await admin
    .from("students")
    .select("id, student_phone, portal_user_id, teacher_id, group_id")
    .eq("id", student_id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle<{
      id: string;
      student_phone: string | null;
      portal_user_id: string | null;
      teacher_id: string;
      group_id: string | null;
    }>();

  if (!student) {
    return Response.json({ error: "مفيش طالب بالبيانات دي." }, { status: 404 });
  }

  if (portal_user_id) {
    const { data: profile } = await admin
      .from("student_profiles")
      .select("user_id, whatsapp")
      .eq("user_id", portal_user_id)
      .maybeSingle<{ user_id: string; whatsapp: string | null }>();
    if (!profile) {
      return Response.json({ error: "حساب البوابة ده مش موجود." }, { status: 404 });
    }

    // الربط محتاج دليل إن الحساب ده بتاع الطالب، مش إن المدرس اختاره —
    // والدليل ما ينفعش يكون دائريًا: أرقام السجل المدرس بيكتبها بنفسه،
    // ورقم ولي الأمر مشترك بين الإخوات. فالمطابقة برقم الطالب نفسه
    // كاملًا ومنسّقًا (لا رقم ولي الأمر، لا مطابقة جزئية)، وفوقها بريد
    // حساب البوابة لازم يكون مؤكدًا من صاحبه.
    if (!phonesMatchFull(profile.whatsapp, student.student_phone)) {
      return Response.json(
        {
          error:
            "الحساب ده مش متطابق مع رقم الطالب نفسه المسجل في سجله. ضيف رقم الطالب (مش رقم ولي الأمر) في سجله، أو راجع رقم الحساب في البوابة.",
        },
        { status: 409 }
      );
    }

    const { data: account, error: accountError } =
      await admin.auth.admin.getUserById(portal_user_id);
    if (accountError || !account?.user) {
      return Response.json(
        { error: "مش عارفين نتأكد من حساب البوابة دلوقتي. جرّب تاني." },
        { status: 503 }
      );
    }
    if (!account.user.email_confirmed_at) {
      return Response.json(
        {
          error:
            "بريد حساب البوابة ده لسه مش مؤكد من صاحبه. خليه يأكد بريده الأول وبعدين اربطه.",
        },
        { status: 409 }
      );
    }

    // ما نبدّلش ربط قائم بحساب تاني في صمت: فك الربط خطوة صريحة الأول،
    // عشان طلبات الدفع المفتوحة ما تتنقلش لحساب جديد من غير قصد واضح.
    if (student.portal_user_id && student.portal_user_id !== portal_user_id) {
      return Response.json(
        { error: "الطالب ده مربوط بحساب بوابة تاني. افكّ الربط منه الأول." },
        { status: 409 }
      );
    }

    // طالب واحد يقدر يرتبط بأكثر من مدرس/مجموعة؛ الممنوع تكرار نفس العلاقة بس.
    let duplicateQuery = admin.from("students").select("id, name")
      .eq("portal_user_id", portal_user_id)
      .eq("teacher_id", student.teacher_id)
      .neq("id", student_id);
    duplicateQuery = student.group_id
      ? duplicateQuery.eq("group_id", student.group_id)
      : duplicateQuery.is("group_id", null);
    const { data: alreadyLinked } = await duplicateQuery.maybeSingle<{ id: string; name: string }>();
    if (alreadyLinked) {
      return Response.json(
        { error: "الحساب ده مربوط بالفعل بنفس المدرس والمجموعة." },
        { status: 409 }
      );
    }
  }

  const { error } = await admin
    .from("students")
    .update({ portal_user_id })
    .eq("id", student_id)
    .eq("teacher_id", auth.teacherId);

  if (error) {
    if (error.code === "23505") {
      return Response.json(
        { error: "الحساب ده مربوط بالفعل بنفس المدرس والمجموعة." },
        { status: 409 }
      );
    }
    return Response.json({ error: "مقدرناش نحفظ الربط. جرّب تاني." }, { status: 500 });
  }

  // الطلبات المفتوحة تتبع الربط الجديد، والمفكوكة تتفرغ.
  const { error: paymentsError } = await admin
    .from("payments")
    .update({ portal_user_id })
    .eq("teacher_id", auth.teacherId)
    .eq("student_id", student_id)
    .is("settled_at", null);

  if (paymentsError) {
    return Response.json({ error: "الربط تم، بس مقدرناش نحدّث الطلبات المفتوحة. حدّث الصفحة." }, { status: 500 });
  }

  return Response.json({ ok: true, student_id, portal_user_id }, { status: 200 });
}
