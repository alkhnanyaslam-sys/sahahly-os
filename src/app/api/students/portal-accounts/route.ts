import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";

export const runtime = "nodejs";

/** حسابات البوابة المتاحة للربط بطالب في كشف المدرس. */
export async function GET() {
  try {
    await requireApiAuth("students.manage");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("student_profiles")
    .select("user_id, full_name, whatsapp")
    .order("full_name", { ascending: true })
    .limit(500);

  if (error) {
    return Response.json({ error: "مقدرناش نجيب حسابات البوابة. حدّث الصفحة وجرّب تاني." }, { status: 500 });
  }

  return Response.json({
    accounts: (data ?? []).map((row) => ({
      id: row.user_id as string,
      name: (row.full_name as string) ?? "",
      whatsapp: (row.whatsapp as string) ?? "",
    })),
  });
}
