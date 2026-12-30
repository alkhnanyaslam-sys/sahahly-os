import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { teacherSummaryTextViolation } from "@/lib/summary-source-core";

export const runtime = "nodejs";

const SOURCE_BUCKET = "mark-schemes";

const TYPE_LABELS: Record<string, string> = {
  homework: "واجب",
  quiz: "اختبار",
  exam: "امتحان",
};

/**
 * الملفات اللي المدرس عنده أصلًا على المنصة، عشان ما يرفعش نفس الملف مرتين:
 * نماذج إجابة الواجبات والامتحانات، والملفات اللي رفعها لمولّد الامتحانات.
 */
export async function GET() {
  let auth;
  try {
    auth = await requireApiAuth("summaries.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  const admin = createAdminClient();

  const [{ data: teacher }, { data: assessments }, listing] = await Promise.all([
    admin
      .from("teachers")
      .select("subject")
      .eq("id", auth.teacherId)
      .maybeSingle<{ subject: string | null }>(),
    admin
      .from("assessments")
      .select("id, title, type, mark_scheme_url, created_at")
      .eq("teacher_id", auth.teacherId)
      .not("mark_scheme_url", "is", null)
      .order("created_at", { ascending: false })
      .limit(30),
    admin.storage
      .from(SOURCE_BUCKET)
      .list(`${auth.teacherId}/exam-sources`, {
        limit: 50,
        sortBy: { column: "created_at", order: "desc" },
      }),
  ]);

  const schemes = (assessments ?? [])
    .map((row) => {
      const path = String(row.mark_scheme_url ?? "").replace(/^\/+/, "");
      if (!path) return null;
      const type = TYPE_LABELS[String(row.type)] ?? "ملف";
      return {
        path,
        label: `${String(row.title)} — نموذج إجابة ${type}`,
        created_at: row.created_at ? String(row.created_at) : null,
      };
    })
    .filter(
      (item): item is { path: string; label: string; created_at: string | null } =>
        item !== null && !teacherSummaryTextViolation(teacher?.subject, item.label)
    );

  const files = (listing.data ?? [])
    .filter(
      (object) =>
        object.name &&
        !object.name.endsWith("/") &&
        !teacherSummaryTextViolation(teacher?.subject, object.name)
    )
    .map((object) => ({
      path: `${auth.teacherId}/exam-sources/${object.name}`,
      label: object.name,
      created_at: object.created_at ?? null,
    }));

  return Response.json({ schemes, files });
}
