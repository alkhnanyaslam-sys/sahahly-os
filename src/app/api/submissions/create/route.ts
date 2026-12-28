import { after } from "next/server";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/server";
import { limitsFor } from "@/lib/plan-limits";
import { teacherPapersThisMonth } from "@/lib/teacher-usage";
import { packageAllowed, packageOffMessage } from "@/lib/packages";
import { convertPdfToImages } from "@/lib/pdf-to-images";
import { runAiGrading } from "@/lib/ai-grading";
import { createSubmissionSchema, firstZodError } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 120;

const RAW_BUCKET = "raw-submissions";
// حدود لكل طالب فوق حد الـIP (تبديل الشبكة كان بيصفّره): التسليم
// الشرعي مرة واحدة لكل واجب، فـ10 محاولات إنشاء للواجب في اليوم
// تكفي إعادات الشبكة وتصحيح ملف مرفوض، و30 للطالب كله تكفي
// واجبات مواد مختلفة في نفس اليوم.
const DAILY_CREATES_PER_ASSESSMENT = 10;
const DAILY_CREATES_PER_STUDENT = 30;

/**
 * استلام تسليم طالب من بوابة /submit (بدون تسجيل دخول):
 * 1) التحقق من كود الطالب وأنه نشط.
 * 2) التحقق من أن الامتحان يخص نفس المدرس، ومن المجموعة والموعد النهائي.
 * 3) التحقق من أن الملفات المذكورة موجودة فعلًا في مجلد الطالب داخل raw-submissions.
 * 4) إنشاء سجل التسليم بحالة pending_ai ثم تشغيل التصحيح الآلي في الخلفية.
 *
 * مسار كل ملف يجب أن يكون بالشكل: {student_id}/{assessment_id}/{file_name}
 * وهذا يمنع أي طالب من ربط ملفات طالب آخر بتسليمه.
 */
export async function POST(request: Request) {
  // البوابة دي بتتفتح بكود طالب بس، فحد المعدّل هو اللي بيمنع تخمين الأكواد
  // بالجملة أو إغراقها بطلبات.
  if (!(await allowRequest("submission-create", clientKey(request), 3600, 20))) {
    return Response.json({ error: "كترت المحاولات. استنى شوية وجرّب تاني." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = createSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const { student_code, assessment_id, file_paths, essay_answer } = parsed.data;
  const essayAnswer = (essay_answer ?? "").trim() || null;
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

  const { data: assessment, error: assessmentError } = await admin
    .from("assessments")
    .select("id, teacher_id, group_id, deadline, mark_scheme_url, answer_mode")
    .eq("id", assessment_id)
    .maybeSingle();

  if (assessmentError) {
    return Response.json(
      { error: "مقدرناش نجيب بيانات الامتحان. جرّب تاني." },
      { status: 500 }
    );
  }

  if (!assessment || assessment.teacher_id !== student.teacher_id) {
    return Response.json(
      { error: "الواجب ده مش متاح لك." },
      { status: 404 }
    );
  }

  if (assessment.group_id && assessment.group_id !== student.group_id) {
    return Response.json(
      { error: "الواجب ده مش لمجموعتك." },
      { status: 403 }
    );
  }

  if (assessment.deadline && new Date(assessment.deadline).getTime() < Date.now()) {
    return Response.json(
      { error: "ميعاد تسليم الواجب ده خلص." },
      { status: 403 }
    );
  }

  // السؤال المقالي: لو الامتحان فيه مقالي، الإجابة المكتوبة شرط. ولو مش فيه،
  // أي نص جاي من الطالب بيتشال — السؤال اللي مش في الامتحان مش بيتخزن.
  const mode = assessment.answer_mode === "mcq_essay" ? "mcq_essay" : "mcq";
  if (mode === "mcq_essay" && (!essayAnswer || essayAnswer.length < 10)) {
    return Response.json(
      { error: "الامتحان ده فيه سؤال مقالي، واكتب إجابتك قبل التسليم." },
      { status: 400 }
    );
  }
  const essayForRow = mode === "mcq_essay" ? essayAnswer : null;

  // ممنوع تسليم على واجب من غير نموذج إجابة: مفيش تصحيح آلي بلا نموذج.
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
    // إعادة إرسال نفس التسليم (الرد ضاع في الشبكة فالطالب داس تاني):
    // المفتاح الطبيعي للتسليم هو (طالب + واجب) وعليه قيد فريد، فالرد
    // الصح نجاح «اتسلّم خلاص» مش خطأ يخليه يعيد الرفع من الأول.
    // من غير معرّف التسليم في الرد — الكود وحده مش إثبات هوية كامل.
    return Response.json(
      { ok: true, duplicate: true, message: "الواجب ده اتسلّم قبل كده ووصلنا خلاص." },
      { status: 200 }
    );
  }

  // مفتاح العدّاد معرّف الطالب الداخلي، مش كوده (سرّ دخول).
  if (
    !(await allowRequest(
      "submission-create-student-assessment",
      `${student.id}:${assessment_id}`,
      86_400,
      DAILY_CREATES_PER_ASSESSMENT
    )) ||
    !(await allowRequest(
      "submission-create-student",
      student.id,
      86_400,
      DAILY_CREATES_PER_STUDENT
    ))
  ) {
    return Response.json(
      { error: "وصلت لحد محاولات التسليم اليومي. استنى لبكرة أو كلّم مدرسك." },
      { status: 429 }
    );
  }

  const folder = `${student.id}/${assessment_id}`;
  const uniquePaths = Array.from(new Set(file_paths));

  const hasInvalidPath = uniquePaths.some((path) => {
    if (!path.startsWith(`${folder}/`)) return true;
    const fileName = path.slice(folder.length + 1);
    return !fileName || fileName.includes("/") || fileName.includes("..");
  });

  if (hasInvalidPath) {
    return Response.json({ error: "مسارات الملفات مش مظبوطة. ارفع الملفات تاني." }, { status: 400 });
  }

  const { data: storedFiles, error: listError } = await admin.storage
    .from(RAW_BUCKET)
    .list(folder, { limit: 100 });

  if (listError) {
    return Response.json(
      { error: "مقدرناش نتأكد من الملفات اللي رفعتها. ارفعها تاني." },
      { status: 500 }
    );
  }

  const storedNames = new Set((storedFiles ?? []).map((file) => file.name));
  const missing = uniquePaths.some(
    (path) => !storedNames.has(path.slice(folder.length + 1))
  );

  if (missing) {
    return Response.json(
      { error: "بعض الملفات ماترفعتش كاملة. ارفعها تاني." },
      { status: 400 }
    );
  }

  // نوع الملف من البايتات اللي فيه، مش من النوع اللي بيقوله: ملف نصي
  // اسمه .png كان بيتقبل وبعدها التصحيح بيعلّق من غير سبب ظاهر.
  for (const path of uniquePaths) {
    const { data: fileBlob, error: downloadError } = await admin.storage
      .from(RAW_BUCKET)
      .download(path);

    if (downloadError || !fileBlob) {
      return Response.json(
        { error: "مقدرناش نقرا الملف اللي رفعته. ارفعه تاني." },
        { status: 400 }
      );
    }

    // سقف الحجم في الكود كمان، مش حد الحاوية بس (10 ميجا للملف).
    if (fileBlob.size > 10 * 1024 * 1024) {
      await admin.storage.from(RAW_BUCKET).remove([path]);
      return Response.json(
        { error: "الملف أكبر من 10 ميجابايت. صغّره وجرّب تاني." },
        { status: 413 }
      );
    }
    const head = Buffer.from(await fileBlob.slice(0, 16).arrayBuffer());
    const sniffedExt =
      head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
        ? "jpg"
        : head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
          ? "png"
          : head.subarray(0, 4).toString("latin1") === "RIFF" &&
              head.subarray(8, 12).toString("latin1") === "WEBP"
            ? "webp"
            : head.subarray(0, 5).toString("latin1") === "%PDF-"
              ? "pdf"
              : null;
    // الامتداد لازم يطابق المحتوى الفعلي: PDF متسمي .jpg (أو العكس)
    // بيترفض وبيتشال، فاللي يتخزن اسمه بيوصف نوعه بصدق دايمًا.
    const pathExt = path.split(".").pop()?.toLowerCase() ?? "";
    const looksLikeFile = sniffedExt !== null && sniffedExt === pathExt;

    if (!looksLikeFile) {
      await admin.storage.from(RAW_BUCKET).remove([path]);
      return Response.json(
        { error: "الملف ده مش صورة ولا PDF. ارفع صورة JPG أو PNG أو WEBP، أو ملف PDF." },
        { status: 400 }
      );
    }
  }

  // سقف صفحات الملف الواحد لطلاب المدرس، من باقة المدرس.
  let teacherPageCap = 20;

  // فرض حد الأوراق الشهرية: نفس الرقم اللي على صفحة الأسعار (300 / 1,500 / مفتوح).
  // والرصيد بيتحسب بدالة واحدة بتقراها اللوحة كمان، فمفيش رقمين مختلفين.
  {
    const { data: teacherRow } = await admin
      .from("teachers")
      .select("plan")
      .eq("id", assessment.teacher_id)
      .maybeSingle();

    const limits = limitsFor(teacherRow?.plan as string | null);
    teacherPageCap = limits.pdfPagesPerFile;

    // الباقة المقفولة من إعدادات المالك بتترفض هنا، في نفس لحظة التسليم.
    const planLabels: Record<string, string> = {
      starter: "البداية",
      pro: "الاحتراف",
      center: "المؤسسات",
    };
    const planId = String(teacherRow?.plan ?? "starter");
    if (!(await packageAllowed("teacher", planId, assessment.teacher_id))) {
      return Response.json(
        { error: packageOffMessage("teacher", planLabels[planId] ?? "البداية") },
        { status: 403 }
      );
    }

    if (limits.maxPapersPerMonth !== null) {
      const used = await teacherPapersThisMonth(admin, assessment.teacher_id);

      if (used >= limits.maxPapersPerMonth) {
        return Response.json(
          {
            error: `وصلت لحد باقتك: ${limits.maxPapersPerMonth.toLocaleString("en-US")} ورقة في الشهر. كلّم مدرسك، أو ضيف أوراق إضافية من صفحة الأسعار.`,
          },
          { status: 403 }
        );
      }
    }
  }

  // ممنوع نخزّن PDF طالب: كل صفحة بتتحول صورة في نفس مجلد التسليم،
  // وبعد ما الصور تتخزن بنشيل الـPDF. لو التحويل فشل، الـPDF بيفضل مكانه
  // والتسليم بيتحوّل مراجعة يدوية — الورقة ما بتضيعش أبدًا.
  let finalPaths = uniquePaths;
  let conversionFailure: string | null = null;
  {
    const pdfPaths = uniquePaths.filter((path) => path.toLowerCase().endsWith(".pdf"));
    if (pdfPaths.length > 0) {
      const collected: string[] = [];
      // سقف الصفحات على التسليم كله، مش على كل ملف لوحده: 20 ملف PDF
      // × 40 صفحة كانوا بيتحولوا 800 صورة تتحمّل وتتبعت للموديل مرة
      // واحدة. كل ملف بياخد اللي فاضل من ميزانية التسليم بس.
      const totalPageCap = Math.max(20, teacherPageCap);
      for (const path of uniquePaths) {
        if (!path.toLowerCase().endsWith(".pdf")) {
          collected.push(path);
          continue;
        }
        const remaining = totalPageCap - collected.length;
        if (remaining <= 0) {
          conversionFailure = `التسليم عدّى حد ${totalPageCap} صفحة للورقة الواحدة.`;
          collected.push(path);
          continue;
        }
        const result = await convertPdfToImages({
          folder,
          pdfPath: path,
          maxPages: remaining,
        });
        if (!result.converted) {
          conversionFailure = result.error ?? "تعذر تحويل ملف الـPDF لصور.";
        }
        collected.push(...result.paths);
      }
      finalPaths = collected;
    }
  }

  const { data: submission, error: insertError } = await admin
    .from("submissions")
    .insert({
      assessment_id,
      student_id: student.id,
      raw_files_urls: finalPaths,
      essay_answer: essayForRow,
      status: "pending_ai",
    })
    .select("id")
    .single();

  if (insertError || !submission) {
    // دبل تاب على زرار التسليم: الطلب التاني بيخبط على قيد «تسليم واحد لكل واجب»،
    // فهو نفس التسليم المنطقي ورده نجاح مكرر، مش «حصل خطأ» 500.
    const code = (insertError as { code?: string } | null)?.code;
    if (code === "23505") {
      return Response.json(
        { ok: true, duplicate: true, message: "الواجب ده اتسلّم قبل كده ووصلنا خلاص." },
        { status: 200 }
      );
    }
    return Response.json(
      { error: "مقدرناش نحفظ التسليم. جرّب تاني." },
      { status: 500 }
    );
  }

  const submissionId = submission.id;

  // التحويل فشل: منمسحش الـPDF، والتسليم بيروح مراجعة يدوية بدل تصحيح آلي
  // على ملف ممكن يتقرا غلط.
  if (conversionFailure) {
    await admin
      .from("submissions")
      .update({
        status: "needs_review",
        ai_score: null,
        final_score: null,
        ai_feedback_summary: `ملف الـPDF اتحفظ زي ما هو بس تحويله لصور فشل (${conversionFailure}). راجع الورقة يدويًا.`,
      })
      .eq("id", submissionId);

    return Response.json(
      {
        ok: true,
        submission_id: submissionId,
        student_name: student.name,
        message: "وصلنا حلك، والورقة محتاجة مراجعة يدوية",
      },
      { status: 201 }
    );
  }

  after(async () => {
    const result = await runAiGrading(submissionId);
    if (!result.ok) {
      console.error(
        `[ai-grading] فشل تصحيح التسليم ${submissionId}: ${result.error ?? "غير معروف"}`
      );
    }
  });

  return Response.json(
    {
      ok: true,
      submission_id: submissionId,
      student_name: student.name,
      message: "وصلنا حلك",
    },
    { status: 201 }
  );
}
