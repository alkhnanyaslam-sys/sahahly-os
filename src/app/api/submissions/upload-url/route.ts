import { z } from "zod";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import {
  firstZodError,
  studentCodeSchema,
  uuidSchema,
} from "@/lib/validation";

export const runtime = "nodejs";

const RAW_BUCKET = "raw-submissions";
const MAX_FILES = 20;
// حدود لكل طالب فوق حد الـIP: تبديل الشبكة/الـIP كان بيصفّر الحد،
// والكود الواحد يقدر يفتح روابط رفع بلا نهاية ويملى التخزين بملفات
// يتيمة (لحد 20 ملفًا في الطلب). التسليم الشرعي مرة واحدة لكل واجب،
// فـ5 محاولات رفع للواجب في اليوم تكفي الإعادات عند وقعة شبكة،
// و20 طلب رفع للطالب في اليوم تكفي واجبات مواد مختلفة.
const DAILY_UPLOAD_URLS_PER_ASSESSMENT = 5;
const DAILY_UPLOAD_URLS_PER_STUDENT = 20;
const ALLOWED_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const uploadUrlSchema = z.object({
  student_code: studentCodeSchema,
  assessment_id: uuidSchema,
  files: z
    .array(
      z.object({
        content_type: z.string().refine((value) => value in ALLOWED_EXTENSIONS, {
          message: "صيغة الملف مش مدعومة. الصيغ اللي بنقبلها: JPG, PNG, WEBP, PDF.",
        }),
      })
    )
    .min(1, "لازم تختار ملف واحد على الأقل.")
    .max(MAX_FILES, `الحد الأقصى ${MAX_FILES} ملفًا لكل تسليم.`),
});

/**
 * إصدار روابط رفع موقّعة لبوابة تسليم الطلاب (بدون تسجيل دخول):
 * 1) التحقق من كود الطالب وأنه نشط.
 * 2) التحقق من أن الواجب يخص نفس المدرس والمجموعة ولم ينتهِ موعده ولم يُسلَّم من قبل.
 * 3) إنشاء مسار لكل ملف بالشكل {student_id}/{assessment_id}/{اسم عشوائي}.{امتداد}
 *    وإصدار رابط رفع موقّع له، فلا يستطيع الطالب الكتابة خارج مجلده.
 */
export async function POST(request: Request) {
  // البوابة دي بتتفتح بكود طالب بس، فحد المعدّل هو اللي بيمنع تخمين الأكواد
  // بالجملة أو إغراقها بطلبات.
  if (!(await allowRequest("submission-upload", clientKey(request), 3600, 40))) {
    return Response.json({ error: "كترت المحاولات. استنى شوية وجرّب تاني." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = uploadUrlSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { student_code, assessment_id, files } = parsed.data;
  const admin = createAdminClient();

  const { data: student, error: studentError } = await admin
    .from("students")
    .select("id, teacher_id, group_id, is_active")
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

  const { data: assessment, error: assessmentError } = await admin
    .from("assessments")
    .select("id, teacher_id, group_id, deadline, mark_scheme_url")
    .eq("id", assessment_id)
    .maybeSingle();

  if (assessmentError) {
    return Response.json(
      { error: "مقدرناش نجيب بيانات الواجب. جرّب تاني." },
      { status: 500 }
    );
  }

  if (!assessment || assessment.teacher_id !== student.teacher_id) {
    return Response.json({ error: "الواجب ده مش متاح لك." }, { status: 404 });
  }

  if (assessment.group_id && assessment.group_id !== student.group_id) {
    return Response.json(
      { error: "الواجب ده مش لمجموعتك." },
      { status: 403 }
    );
  }

  if (assessment.deadline && new Date(assessment.deadline).getTime() < Date.now()) {
    return Response.json({ error: "ميعاد تسليم الواجب ده خلص." }, { status: 403 });
  }

  // ممنوع تسليم على واجب من غير نموذج إجابة: التصحيح الآلي بلا نموذج بيخمّن الدرجة.
  if (!assessment.mark_scheme_url) {
    return Response.json(
      { error: "الواجب ده مش جاهز للتسليم. كلّم مدرسك يرفع نموذج الإجابة الأول." },
      { status: 403 }
    );
  }

  const { data: existing, error: existingError } = await admin
    .from("submissions")
    .select("id")
    .eq("assessment_id", assessment_id)
    .eq("student_id", student.id)
    .limit(1)
    .maybeSingle();

  if (existingError) {
    return Response.json(
      { error: "مقدرناش نتأكد من حالة التسليم. جرّب تاني." },
      { status: 500 }
    );
  }

  if (existing) {
    return Response.json({ error: "الواجب ده اتسلّم قبل كده." }, { status: 409 });
  }

  // مفتاح العدّاد معرّف الطالب الداخلي، مش كوده — الكود سرّ دخول
  // وماينفعش يتخزن كنص في جدول العدّادات.
  if (
    !(await allowRequest(
      "submission-upload-student-assessment",
      `${student.id}:${assessment_id}`,
      86_400,
      DAILY_UPLOAD_URLS_PER_ASSESSMENT
    )) ||
    !(await allowRequest(
      "submission-upload-student",
      student.id,
      86_400,
      DAILY_UPLOAD_URLS_PER_STUDENT
    ))
  ) {
    return Response.json(
      { error: "وصلت لحد محاولات الرفع اليومي. استنى لبكرة أو كلّم مدرسك." },
      { status: 429 }
    );
  }

  const folder = `${student.id}/${assessment_id}`;
  const uploads: Array<{ path: string; token: string; signed_url: string }> = [];

  for (const file of files) {
    const extension = ALLOWED_EXTENSIONS[file.content_type] ?? "jpg";
    const path = `${folder}/${crypto.randomUUID()}.${extension}`;

    const { data, error } = await admin.storage
      .from(RAW_BUCKET)
      .createSignedUploadUrl(path);

    if (error || !data) {
      return Response.json(
        { error: "مقدرناش نجهّز رفع الملفات. جرّب تاني." },
        { status: 500 }
      );
    }

    uploads.push({ path, token: data.token, signed_url: data.signedUrl });
  }

  return Response.json({ ok: true, uploads }, { status: 200 });
    }
