import type { NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { auditOwnerAction, csvResponse, ownerJson, ownerTimeout } from "@/lib/owner-center";
import {
  centerStudentQuery, LANGUAGE_LABELS, namesFor, platformStudentQuery,
  type CenterStudentRow, type PlatformStudentRow,
} from "@/lib/owner-people";
import { STUDENT_PLAN_LABELS, normalizeStudentPlan } from "@/lib/plan-limits";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireApiAdminScope("users.export");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح." }, 403);
    return ownerJson({ error: "غير مصرح." }, 403);
  }
  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  if (sp.tab === "center") {
    const { data } = await centerStudentQuery(sp).limit(5000).abortSignal(ownerTimeout());
    const rows = (data ?? []) as CenterStudentRow[];
    const teachers = await namesFor("teachers", rows.map((r) => r.teacher_id));
    await auditOwnerAction({ action: "center_students.export", entityType: "students", details: { rows: rows.length } });
    return csvResponse(
      "nazemly-center-students.csv",
      ["الاسم", "الكود", "هاتف الطالب", "هاتف ولي الأمر", "المدرس", "نشط", "تاريخ التسجيل", "المعرف"],
      rows.map((r) => [r.name, r.student_code, r.student_phone, r.parent_phone, teachers.get(r.teacher_id) ?? r.teacher_id, r.is_active ? "نعم" : "لا", r.created_at, r.id])
    );
  }
  const { data } = await platformStudentQuery(sp).limit(5000).abortSignal(ownerTimeout());
  const rows = (data ?? []) as PlatformStudentRow[];
  await auditOwnerAction({ action: "students.export", entityType: "student_profiles", details: { rows: rows.length } });
  return csvResponse(
    "nazemly-students.csv",
    ["الاسم", "واتساب", "العمر", "الدولة", "لغة الدراسة", "الباقة", "المرحلة", "الصف", "تاريخ التسجيل", "المعرف"],
    rows.map((r) => [
      r.full_name, r.whatsapp, r.age, r.country,
      LANGUAGE_LABELS[r.study_language ?? ""] ?? r.study_language,
      STUDENT_PLAN_LABELS[normalizeStudentPlan(r.plan)], r.stage_id, r.grade_id, r.created_at, r.user_id,
    ])
  );
}
