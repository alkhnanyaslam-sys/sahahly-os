import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiAuthError, requireApiAdminScope, requireApiSuperAdmin } from "@/lib/auth";
import { auditOwnerAction, isSameOrigin, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { isUuid, table } from "@/lib/owner-people";
import { firstZodError } from "@/lib/validation";
import { SECOND_LANGUAGE_CODES } from "@/lib/second-language-core";

export const runtime = "nodejs";

/**
 * تعديل طالب منصة (student_profiles — ومنه الباقة الفعلية plan)
 * أو تفعيل/إيقاف طالب سنتر (students.is_active) أو ملاحظة إدارية.
 * تعديل الملف الدراسي (نظام/مرحلة/صف/شعبة/سنة/ترم) للمالك فقط
 * (requireApiSuperAdmin) — أي دور إداري آخر مرفوض خادميًا، وكل
 * تغيير بيتسجل قبل/بعد في admin_audit_log.
 */
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    fullName: z.string().trim().min(2).max(120),
    whatsapp: z.string().trim().max(20),
    age: z.number().int().min(5).max(99).nullable(),
    country: z.string().trim().max(60),
    studyLanguage: z.enum(["ar", "en", "fr", "de"]),
    plan: z.enum(["free", "smart", "camp"]),
  }),
  z.object({
    action: z.literal("study_profile"),
    systemId: z.string().uuid().nullable(),
    stageId: z.string().uuid().nullable(),
    gradeId: z.string().uuid().nullable(),
    trackId: z.string().uuid().nullable(),
    academicYearId: z.string().uuid().nullable(),
    currentTerm: z.enum(["term1", "term2", "full_year"]).nullable(),
    // اللغة الثانية مقفولة على الطالب؛ تعديلها هنا للمالك فقط.
    secondLanguage: z.enum(SECOND_LANGUAGE_CODES).nullable().optional(),
  }),
  z.object({ action: z.literal("center_active"), isActive: z.boolean() }),
  z.object({ action: z.literal("note"), note: z.string().trim().min(1).max(500) }),
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOrigin(request)) return ownerJson({ error: "الطلب ده مش مسموح من هنا." }, 403);
  try {
    await requireApiAdminScope("users.manage");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
    return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
  }
  const { id } = await context.params;
  if (!isUuid(id)) return ownerJson({ error: "الطالب مش موجود." }, 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return ownerJson({ error: firstZodError(parsed.error, "الطلب مش مظبوط.") }, 400);
  const input = parsed.data;


  if (input.action === "study_profile") {
    // المالك فقط: حتى المدير العام (admin) ممنوع من تغيير ملف الطالب الدراسي.
    try {
      await requireApiSuperAdmin();
    } catch {
      return ownerJson({ error: "تعديل الملف الدراسي للطالب من صلاحية المالك فقط." }, 403);
    }

    const { data: beforeCore, error: beforeCoreError } = await table("student_profiles")
      .select("user_id, full_name, system_id, stage_id, grade_id, track_id")
      .eq("user_id", id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (beforeCoreError)
      return ownerJson(
        { error: "أعمدة الملف الدراسي غير متاحة في قاعدة البيانات الحالية — طبّق migration 057 الأول." },
        503
      );
    if (!beforeCore) return ownerJson({ error: "الطالب مش موجود." }, 404);

    // السنة/الترم من 055/057؛ غياب الأعمدة حالة صادقة مش كسر.
    const { data: beforeYearTerm, error: yearTermProbeError } = await table("student_profiles")
      .select("academic_year_id, current_term, second_language")
      .eq("user_id", id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    const yearTermAvailable = !yearTermProbeError;

    // تطبيع التسلسل خادميًا: الشعبة تحدد الصف، والصف يحدد المرحلة والنظام،
    // وأي تعارض صريح بين المُدخل والمشتق يُرفض بدل حفظ ملف مختلط المناهج.
    let { systemId, stageId, gradeId, trackId } = input;
    const labels: Record<string, string | null> = {
      system: null, stage: null, grade: null, track: null, academicYear: null,
    };
    if (trackId) {
      const { data: track } = await table("education_tracks")
        .select("id, name, grade_id").eq("id", trackId).abortSignal(ownerTimeout()).maybeSingle();
      if (!track) return ownerJson({ error: "الشعبة المختارة مش موجودة." }, 400);
      if (gradeId && gradeId !== track.grade_id)
        return ownerJson({ error: "الشعبة المختارة مش تابعة للصف المختار." }, 400);
      gradeId = track.grade_id;
      labels.track = track.name;
    }
    if (gradeId) {
      const { data: grade } = await table("education_grades")
        .select("id, name, stage_id").eq("id", gradeId).abortSignal(ownerTimeout()).maybeSingle();
      if (!grade) return ownerJson({ error: "الصف المختار مش موجود." }, 400);
      if (stageId && stageId !== grade.stage_id)
        return ownerJson({ error: "الصف المختار مش تابع للمرحلة المختارة." }, 400);
      stageId = grade.stage_id;
      labels.grade = grade.name;
    }
    if (stageId) {
      const { data: stage } = await table("education_stages")
        .select("id, name, system_id").eq("id", stageId).abortSignal(ownerTimeout()).maybeSingle();
      if (!stage) return ownerJson({ error: "المرحلة المختارة مش موجودة." }, 400);
      if (systemId && systemId !== stage.system_id)
        return ownerJson({ error: "المرحلة/الصف المختار مش تابع للنظام المختار — ممنوع خلط المناهج." }, 400);
      systemId = stage.system_id;
      labels.stage = stage.name;
    }
    if (systemId) {
      const { data: system } = await table("education_systems")
        .select("id, name").eq("id", systemId).abortSignal(ownerTimeout()).maybeSingle();
      if (!system) return ownerJson({ error: "النظام المختار مش موجود." }, 400);
      labels.system = system.name;
    }
    if (input.academicYearId && yearTermAvailable) {
      const { data: year } = await table("academic_years")
        .select("id, code").eq("id", input.academicYearId).abortSignal(ownerTimeout()).maybeSingle();
      if (!year) return ownerJson({ error: "السنة الدراسية المختارة مش موجودة." }, 400);
      labels.academicYear = year.code;
    }

    const afterCore = {
      system_id: systemId,
      stage_id: stageId,
      grade_id: gradeId,
      track_id: trackId,
    };
    const { error: coreError } = await table("student_profiles")
      .update(afterCore)
      .eq("user_id", id)
      .abortSignal(ownerTimeout());
    if (coreError) {
      return ownerJson(
        { error: "مقدرناش نحفظ الملف الدراسي. لو أعمدة النظام/الصف مش مطبّقة طبّق migration 057 الأول." },
        503
      );
    }

    let warning: string | undefined;
    const yearTermChanged =
      yearTermAvailable &&
      ((beforeYearTerm?.academic_year_id ?? null) !== input.academicYearId ||
        (beforeYearTerm?.current_term ?? null) !== input.currentTerm);
    if (!yearTermAvailable && (input.academicYearId || input.currentTerm)) {
      warning =
        "اتحفظ النظام/الصف/الشعبة، لكن السنة/الترم ما اتحفظوش: أعمدتهما محتاجة migration 055 ثم 057 مطبّقة.";
    } else if (yearTermAvailable) {
      // curriculum_id يُصفَّر مع أي تغيير ملف دراسي عشان ما يفضلش منهج
      // قديم مربوط بصف/نظام جديد؛ إعادة الربط تتم من إعداد الطالب/المناهج.
      const { error: yearTermError } = await table("student_profiles")
        .update({
          academic_year_id: input.academicYearId,
          current_term: input.currentTerm,
          curriculum_id: null,
        })
        .eq("user_id", id)
        .abortSignal(ownerTimeout());
      if (yearTermError && yearTermChanged) {
        warning =
          "اتحفظ النظام/الصف/الشعبة، لكن حفظ السنة/الترم فشل — راجع migration 055/057 وجرّب تاني.";
      }
    }

    if (input.secondLanguage !== undefined) {
      const { error: langError } = await table("student_profiles")
        .update({ second_language: input.secondLanguage })
        .eq("user_id", id)
        .abortSignal(ownerTimeout());
      if (langError && !warning) {
        warning =
          "اتحفظ الملف الدراسي، لكن اللغة الثانية ما اتحفظتش: عمودها محتاج migration 060 مطبّقة.";
      }
    }

    await auditOwnerAction({
      action: "student.study_profile_change",
      entityType: "student_profile",
      entityId: id,
      details: {
        student_name: beforeCore.full_name,
        before: {
          system_id: beforeCore.system_id ?? null,
          stage_id: beforeCore.stage_id ?? null,
          grade_id: beforeCore.grade_id ?? null,
          track_id: beforeCore.track_id ?? null,
          academic_year_id: beforeYearTerm?.academic_year_id ?? null,
          current_term: beforeYearTerm?.current_term ?? null,
          second_language: beforeYearTerm?.second_language ?? null,
        },
        after: {
          ...afterCore,
          academic_year_id: yearTermAvailable ? input.academicYearId : (beforeYearTerm?.academic_year_id ?? null),
          current_term: yearTermAvailable ? input.currentTerm : (beforeYearTerm?.current_term ?? null),
          second_language: input.secondLanguage ?? (beforeYearTerm?.second_language ?? null),
        },
        after_labels: labels,
        ...(warning ? { warning } : {}),
      },
    });
    return ownerJson({ ok: true, ...(warning ? { warning } : {}) });
  }

  if (input.action === "center_active") {
    const { data: existing } = await table("students")
      .select("id, name, is_active, teacher_id")
      .eq("id", id)
      .abortSignal(ownerTimeout())
      .maybeSingle();
    if (!existing) return ownerJson({ error: "الطالب مش موجود." }, 404);
    const { error } = await table("students")
      .update({ is_active: input.isActive })
      .eq("id", id)
      .abortSignal(ownerTimeout());
    if (error) return ownerJson({ error: "مقدرناش نحفظ التغيير. جرّب تاني." }, 500);
    await auditOwnerAction({
      action: input.isActive ? "center_student.activate" : "center_student.deactivate",
      entityType: "student",
      entityId: id,
      details: { name: existing.name, teacher_id: existing.teacher_id },
    });
    return ownerJson({ ok: true });
  }

  const { data: existing } = await table("student_profiles")
    .select("user_id, full_name, plan")
    .eq("user_id", id)
    .abortSignal(ownerTimeout())
    .maybeSingle();
  if (!existing) return ownerJson({ error: "الطالب مش موجود." }, 404);

  if (input.action === "note") {
    await auditOwnerAction({
      action: "student.note",
      entityType: "student_profile",
      entityId: id,
      details: { note: input.note, student_name: existing.full_name },
    });
    return ownerJson({ ok: true });
  }

  const update = {
    full_name: input.fullName,
    whatsapp: input.whatsapp || null,
    age: input.age,
    country: input.country || null,
    study_language: input.studyLanguage,
    plan: input.plan,
  };
  const { error } = await table("student_profiles")
    .update(update)
    .eq("user_id", id)
    .abortSignal(ownerTimeout());
  if (error) return ownerJson({ error: "مقدرناش نحفظ التغيير. جرّب تاني." }, 500);
  await auditOwnerAction({
    action: existing.plan !== input.plan ? "student.plan_change" : "student.update",
    entityType: "student_profile",
    entityId: id,
    details: { before: existing, after: update },
  });
  return ownerJson({ ok: true });
}
