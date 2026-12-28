import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, hasPermission, requireApiAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * بحث المدرس داخل بياناته فقط: طلاب ومجموعات وتقييمات مقيدة بـ teacher_id
 * الخاص بصاحب الجلسة وبصلاحيات دوره. قراءة فقط، بلا أي كتابة.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireApiAuth("dashboard.view");
    // فواصل PostgREST في or() بتتشال قبل بناء النمط، فبحث المستخدم
    // ما يقدرش يضيف شروط فلترة من عنده (حقن فلتر).
    const query = (new URL(request.url).searchParams.get("q") ?? "")
      .replace(/[,()"\\]/g, " ")
      .trim()
      .slice(0, 80);
    if (query.length < 2) return Response.json({ results: [] });

    const admin = createAdminClient();
    const pattern = `%${query.replace(/[%_\\]/g, "\\$&")}%`;
    const canStudents = hasPermission(auth.role, "students.manage");
    const canAssessments = hasPermission(auth.role, "assessments.manage");

    const [students, groups, assessments] = await Promise.all([
      canStudents
        ? admin
            .from("students")
            .select("id, name, student_code")
            .eq("teacher_id", auth.teacherId)
            .or(`name.ilike.${pattern},student_code.ilike.${pattern}`)
            .order("name")
            .limit(6)
            .abortSignal(AbortSignal.timeout(4000))
        : Promise.resolve({ data: [] as { id: string; name: string; student_code: string }[] }),
      canStudents
        ? admin
            .from("groups")
            .select("id, name, grade_level")
            .eq("teacher_id", auth.teacherId)
            .ilike("name", pattern)
            .order("name")
            .limit(4)
            .abortSignal(AbortSignal.timeout(4000))
        : Promise.resolve({ data: [] as { id: string; name: string; grade_level: string }[] }),
      canAssessments
        ? admin
            .from("assessments")
            .select("id, title")
            .eq("teacher_id", auth.teacherId)
            .ilike("title", pattern)
            .order("created_at", { ascending: false })
            .limit(4)
            .abortSignal(AbortSignal.timeout(4000))
        : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    ]);

    const results = [
      ...(students.data ?? []).map((row) => ({
        kind: "طالب",
        label: row.name,
        hint: row.student_code,
        href: "/dashboard/students",
      })),
      ...(groups.data ?? []).map((row) => ({
        kind: "مجموعة",
        label: row.name,
        hint: row.grade_level,
        href: "/dashboard/groups",
      })),
      ...(assessments.data ?? []).map((row) => ({
        kind: "تقييم",
        label: row.title,
        hint: "",
        href: `/dashboard/assessments/${row.id}/questions`,
      })),
    ];
    return Response.json({ results });
  } catch (error) {
    const authResponse = authErrorResponse(error);
    if (authResponse) return authResponse;
    return Response.json({ results: [] });
  }
}
