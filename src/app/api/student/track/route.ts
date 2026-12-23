import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { signupOptions } from "@/lib/signup-options";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    track_id: z.string().uuid().optional(),
    grade_id: z.string().uuid().optional(),
    system_id: z.string().uuid().optional(),
    stage_id: z.string().uuid().optional(),
    current_term: z.enum(["term1", "term2", "full_year"]).optional(),
    acknowledged: z.boolean().optional(),
  })
  .refine((value) => value.track_id || value.grade_id, {
    message: "اختار الصف أو الشعبة.",
  });

/**
 * حفظ صف/شعبة الطالب أول مرة أو استكمال ملف ناقص — وبعد الاكتمال قفل.
 *
 * القاعدة المعتمدة: بعد تأكيد التأهيل، الصف/النظام/الشعبة/السنة/الترم
 * ما بيتغيّروش من حساب الطالب نهائيًا. الفرض هنا خادمي (مش إخفاء زر):
 * ملف مكتمل + طلب مختلف = 403 برسالة التواصل مع الدعم، من غير أي
 * إفصاح عن أي صلاحية تعديل أخرى. وتريجر هجرة 058 بيفرض نفس القفل
 * على مستوى قاعدة البيانات ضد أي كتابة مباشرة بسياسة RLS.
 * سجل الاختبارات والتقدم ما بيتمسش في أي حال.
 */
export async function POST(request: Request) {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    throw error;
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return Response.json({ error: "اختار الصف أو الشعبة من القايمة." }, { status: 422 });
  }

  const options = await signupOptions();
  const track = parsed.data.track_id
    ? options.tracks.find((item) => item.id === parsed.data.track_id) ?? null
    : null;
  if (parsed.data.track_id && !track) {
    return Response.json(
      { error: "الشعبة دي مش موجودة. حدّث الصفحة واختار تاني." },
      { status: 404 }
    );
  }
  const gradeId = track?.grade_id ?? parsed.data.grade_id ?? null;
  const grade = gradeId
    ? options.grades.find((item) => item.id === gradeId) ?? null
    : null;
  if (!grade) {
    return Response.json(
      { error: "الصف ده مش موجود. حدّث الصفحة واختار تاني." },
      { status: 404 }
    );
  }
  if (parsed.data.grade_id && track && track.grade_id !== parsed.data.grade_id) {
    return Response.json(
      { error: "الشعبة دي مش من شعب الصف المختار." },
      { status: 422 }
    );
  }
  if (parsed.data.stage_id && parsed.data.stage_id !== grade.stage_id) {
    return Response.json(
      { error: "الصف مش من المرحلة المختارة." },
      { status: 422 }
    );
  }
  const stage = options.stages.find((item) => item.id === grade.stage_id) ?? null;
  const systemId = parsed.data.system_id ?? stage?.system_id ?? null;
  if (stage && systemId && stage.system_id !== systemId) {
    return Response.json(
      { error: "النظام والمرحلة غير متطابقين." },
      { status: 422 }
    );
  }
  const gradeHasTracks =
    grade.has_tracks || options.tracks.some((item) => item.grade_id === grade.id);
  if (gradeHasTracks && !track) {
    return Response.json(
      { error: "الصف ده له شعب، اختار شعبتك عشان موادك تظهر لك." },
      { status: 422 }
    );
  }

  const admin = createAdminClient();
  const { data: current, error: readError } = await admin
    .from("student_profiles")
    .select("system_id, stage_id, grade_id, track_id")
    .eq("user_id", student.userId)
    .maybeSingle<{
      system_id: string | null;
      stage_id: string | null;
      grade_id: string | null;
      track_id: string | null;
    }>();
  if (readError) {
    return Response.json({ error: "مقدرناش نقرا ملفك دلوقتي. جرّب تاني." }, { status: 500 });
  }
  if (!current) {
    return Response.json(
      { error: "مفيش ملف طالب مربوط بحسابك، فاختيارك ما اتحفظش. كلّم دعم نظملي." },
      { status: 404 }
    );
  }

  // القفل الخادمي: ملف مكتمل لا يقبل أي تغيير من حساب الطالب.
  if (current.grade_id) {
    const currentGrade =
      options.grades.find((item) => item.id === current.grade_id) ?? null;
    const currentHasTracks = Boolean(
      currentGrade &&
        (currentGrade.has_tracks ||
          options.tracks.some((item) => item.grade_id === currentGrade.id))
    );
    const alreadyComplete = Boolean(
      currentGrade && (!currentHasTracks || current.track_id)
    );
    if (alreadyComplete) {
      const same =
        current.grade_id === grade.id &&
        (current.track_id ?? null) === (track?.id ?? null) &&
        (current.system_id ?? systemId) === systemId;
      if (!same) {
        return Response.json(
          {
            error:
              "بيانات صفك متسجلة ومش بتتغيّر من حسابك. لو فيها غلطة، تواصل مع دعم نظملي.",
            code: "onboarding_locked",
          },
          { status: 403 }
        );
      }
      return Response.json({
        ok: true,
        already_complete: true,
        track_id: current.track_id,
        grade_id: current.grade_id,
      });
    }
  }

  // أول تأكيد أو استكمال ناقص: الإقرار شرط قبل القفل.
  if (parsed.data.acknowledged !== true) {
    return Response.json(
      {
        error: "راجع بيانات صفك وأقرّ إنها صحيحة قبل التأكيد، لأنها مش هتتغيّر من حسابك بعد كده.",
        code: "acknowledgement_required",
      },
      { status: 422 }
    );
  }

  const { data: updatedRows, error } = await admin
    .from("student_profiles")
    .update({
      track_id: track?.id ?? null,
      grade_id: grade.id,
      stage_id: grade.stage_id,
      system_id: systemId,
    })
    .eq("user_id", student.userId)
    .select("user_id");

  if (!error && (!updatedRows || updatedRows.length === 0)) {
    return Response.json(
      { error: "مفيش ملف طالب مربوط بحسابك، فاختيارك ما اتحفظش. كلّم دعم نظملي." },
      { status: 404 }
    );
  }
  if (error) {
    return Response.json({ error: "مقدرناش نحفظ اختيارك. جرّب تاني." }, { status: 500 });
  }

  // الترم وختم القفل بأفضل جهد بعد هجرتي 055/058؛ القفل الخادمي فوق
  // شغال قبل تطبيقهما.
  if (parsed.data.current_term) {
    await admin
      .from("student_profiles")
      .update({ current_term: parsed.data.current_term } as never)
      .eq("user_id", student.userId)
      .then(
        () => undefined,
        () => undefined
      );
  }
  const now = new Date().toISOString();
  await admin
    .from("student_profiles")
    .update({ onboarding_acknowledged_at: now, onboarding_locked_at: now } as never)
    .eq("user_id", student.userId)
    .then(
      () => undefined,
      () => undefined
    );

  return Response.json({
    ok: true,
    locked: true,
    track_id: track?.id ?? null,
    track_name: track?.name ?? null,
    grade_id: grade.id,
    grade_name: grade.name,
  });
}
