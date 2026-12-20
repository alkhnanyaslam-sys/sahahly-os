import { z } from "zod";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { firstZodError, studentCodeSchema } from "@/lib/validation";
import { limitsFor } from "@/lib/plan-limits";

export const runtime = "nodejs";

const availableSchema = z.object({
  student_code: studentCodeSchema,
});

/**
 * جلب بيانات الطالب والواجبات/الامتحانات المتاحة له في بوابة /submit (بدون تسجيل دخول):
 * 1) التحقق من كود الطالب وأنه نشط.
 * 2) جلب واجبات المدرس الموجهة لمجموعة الطالب أو لجميع المجموعات (group_id فارغ).
 * 3) استبعاد الواجبات التي انتهى موعدها أو التي سلّمها الطالب من قبل.
 *
 * لا يُرجع هذا المسار أي بيانات حساسة (مثل أرقام الهواتف أو نماذج الإجابة)،
 * فقط الاسم والمجموعة وعناوين الواجبات.
 */
export async function POST(request: Request) {
  // البوابة دي بتتفتح بكود طالب بس، فحد المعدّل هو اللي بيمنع تخمين الأكواد
  // بالجملة أو إغراقها بطلبات.
  if (!(await allowRequest("submission-available", clientKey(request), 600, 30))) {
    return Response.json({ error: "كترت المحاولات. استنى شوية وجرّب تاني." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = availableSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { student_code } = parsed.data;
  const admin = createAdminClient();

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id, teacher_id, group_id, name, is_active")
    .eq("student_code", student_code)
    .maybeSingle();

  if (studentError) {
    return Response.json(
      { error: "مقدرناش نتأكد من كود الطالب. جرّب تاني." },
      { status: 500 }
    );
  }

  if (!student) {
    return Response.json({ error: "كود الطالب مش صح. راجعه واكتبه تاني." }, { status: 404 });
  }

  if (!student.is_active) {
    return Response.json(
      { error: "حسابك مش مفعّل. كلّم المدرس." },
      { status: 403 }
    );
  }

  // سقف صفحات الملف الواحد لطلاب المدرس: من باقة المدرس، مش من باقة الطالب.
  const { data: teacherPlanRow } = await admin
    .from("teachers")
    .select("plan")
    .eq("id", student.teacher_id)
    .maybeSingle<{ plan: string | null }>();
  const pageCap = limitsFor(teacherPlanRow?.plan ?? null).pdfPagesPerFile;

  let groupName: string | null = null;
  let assessmentsQuery = admin
    .from("assessments")
    .select("id, title, type, total_marks, deadline, group_id, answer_mode, created_at")
    .eq("teacher_id", student.teacher_id)
    // الأقرب ميعادًا الأول: ده اللي الطالب بيدور عليه.
    .order("deadline", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(50);

  if (student.group_id) {
    assessmentsQuery = assessmentsQuery.or(
      `group_id.is.null,group_id.eq.${student.group_id}`
    );

    const { data: group } = await admin
      .from("groups")
      .select("name")
      .eq("id", student.group_id)
      .maybeSingle();
    groupName = group?.name ?? null;
  } else {
    assessmentsQuery = assessmentsQuery.is("group_id", null);
  }

  const { data: assessments, error: assessmentsError } = await assessmentsQuery;

  if (assessmentsError) {
    return Response.json(
      { error: "مقدرناش نجيب الواجبات المتاحة. جرّب تاني." },
      { status: 500 }
    );
  }

  const { data: submitted, error: submittedError } = await admin
    .from("submissions")
    .select("assessment_id")
    .eq("student_id", student.id);

  if (submittedError) {
    return Response.json(
      { error: "مقدرناش نجيب بيانات التسليمات. جرّب تاني." },
      { status: 500 }
    );
  }

  // نتائج الطالب المعتمدة: بكوده يشوف درجته من نفس الصفحة اللي سلّم منها،
  // من غير ما يعمل حساب. الدرجة بتظهر بعد اعتماد المدرس بس.
  const { data: approvedRows } = await admin
    .from("submissions")
    .select("assessment_id, final_score, approved_at")
    .eq("student_id", student.id)
    .in("status", ["approved", "sent_to_parent"])
    .order("approved_at", { ascending: false })
    .limit(20);

  const titleById = new Map((assessments ?? []).map((row) => [row.id, row] as const));
  const results = (approvedRows ?? [])
    .map((row) => {
      const assessment = titleById.get(row.assessment_id);
      if (!assessment) return null;
      return {
        assessment_title: assessment.title,
        score: row.final_score === null ? null : Number(row.final_score),
        total_marks: Number(assessment.total_marks),
        approved_at: row.approved_at,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  const submittedIds = new Set((submitted ?? []).map((row) => row.assessment_id));
  const now = Date.now();

  const available = (assessments ?? [])
    .filter((assessment) => {
      if (submittedIds.has(assessment.id)) return false;
      if (assessment.deadline && new Date(assessment.deadline).getTime() < now) {
        return false;
      }
      return true;
    })
    .map((assessment) => ({
      id: assessment.id,
      title: assessment.title,
      type: assessment.type,
      total_marks: assessment.total_marks,
      deadline: assessment.deadline,
      // الطالب بيعرف من هنا إن الامتحان فيه سؤال مقالي، فتظهر له خانة الكتابة.
      answer_mode: assessment.answer_mode === "mcq_essay" ? "mcq_essay" : "mcq",
    }));

  return Response.json(
    {
      ok: true,
      page_cap: pageCap,
      // الاسم مش بيتبعت: البوابة بتتفتح بكود، والكود مش سر قوي كفاية
      // إنه يرجّع اسم طالب لأي حد يعرفه. المجموعة كفاية للتأكيد.
      student: { group_name: groupName },
      assessments: available,
      results,
    },
    { status: 200 }
  );
}
