import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { sendPushToUsers, studentPortalIdsForTeacher } from "@/lib/web-push";
import { teacherNotificationTitle } from "@/lib/notification-copy";

export const runtime = "nodejs";

/**
 * نشر التقييم خطوة مستقلة عن إنشائه وحفظ أسئلته:
 * مسودة بلا أسئلة لا تصل للطالب أبدًا، والنشر يرفض قبل اكتمال العدد
 * الذي حدده المدرس، ثم يرسل إشعار المجموعة مرة واحدة.
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let auth;
  try {
    auth = await requireApiAuth("assessments.manage");
  } catch (error) {
    return (
      authErrorResponse(error) ??
      Response.json(
        { error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." },
        { status: 500 }
      )
    );
  }
  if (auth.readOnly) {
    return Response.json(
      { error: "التجربة خلصت أو الاشتراك انتهى. الحساب شغال للقراءة بس." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: assessment } = await (admin as any)
    .from("assessments")
    .select(
      "id, title, type, group_id, duration_minutes, expected_question_count, published_at, archived_at"
    )
    .eq("id", id)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();

  if (!assessment || assessment.archived_at) {
    return Response.json({ error: "التقييم مش موجود." }, { status: 404 });
  }
  if (!assessment.group_id) {
    return Response.json(
      { error: "اختار المجموعة الأول قبل نشر التقييم." },
      { status: 422 }
    );
  }

  const { count, error: countError } = await admin
    .from("assessment_questions")
    .select("id", { count: "exact", head: true })
    .eq("assessment_id", id);
  if (countError) {
    return Response.json(
      { error: "مقدرناش نتأكد من أسئلة التقييم. جرّب تاني." },
      { status: 500 }
    );
  }

  const questionCount = count ?? 0;
  if (questionCount === 0) {
    return Response.json(
      {
        error:
          "التقييم لسه مسودة ومفيهوش أسئلة إلكترونية، فمش هيتنشر للطلاب. ضيف الأسئلة واحفظها الأول.",
        status: "draft",
        questions_count: 0,
      },
      { status: 422 }
    );
  }
  if (
    assessment.expected_question_count &&
    questionCount !== assessment.expected_question_count
  ) {
    return Response.json(
      {
        error: `التقييم لسه مسودة: انت حددت ${assessment.expected_question_count} سؤال والمحفوظ ${questionCount}. كمّل العدد قبل النشر.`,
        status: "draft",
        questions_count: questionCount,
      },
      { status: 422 }
    );
  }

  if (assessment.published_at) {
    return Response.json({
      ok: true,
      already_published: true,
      status: "published",
      published_at: assessment.published_at,
      questions_count: questionCount,
    });
  }

  const publishedAt = new Date().toISOString();
  const { data: published, error: publishError } = await (admin as any)
    .from("assessments")
    .update({ published_at: publishedAt })
    .eq("id", id)
    .eq("teacher_id", auth.teacherId)
    .is("published_at", null)
    .select("id, published_at")
    .maybeSingle();

  if (publishError) {
    return Response.json(
      { error: "مقدرناش ننشر التقييم. جرّب تاني." },
      { status: 500 }
    );
  }
  if (!published) {
    // نشر متزامن سبقنا: النتيجة نفسها ولا إشعار مكرر.
    return Response.json({
      ok: true,
      already_published: true,
      status: "published",
      questions_count: questionCount,
    });
  }

  const [{ data: teacher }, { data: group }] = await Promise.all([
    admin.from("teachers").select("name, subject").eq("id", auth.teacherId).maybeSingle(),
    admin.from("groups").select("name").eq("id", assessment.group_id).maybeSingle(),
  ]);
  const title = teacherNotificationTitle({
    teacherName: teacher?.name,
    subject: teacher?.subject,
    groupName: group?.name,
    kind: assessment.type === "homework" ? "homework" : assessment.type === "mock_exam" ? "exam" : "quiz",
    headline: assessment.title,
  });
  const body = `«${assessment.title}» (${questionCount} سؤال${
    assessment.duration_minutes ? `، ${assessment.duration_minutes} دقيقة` : ""
  }). افتحه وسلّمه إلكترونيًا من حسابك.`;

  const { error: notificationError } = await (admin as any)
    .from("notifications")
    .insert({
      teacher_id: auth.teacherId,
      title,
      body,
      audience: "group",
      group_id: assessment.group_id,
      kind: "assessment_published",
      action_url: `/student/assessments/${id}`,
      dedupe_key: `assessment-published:${id}`,
    });
  if (notificationError && notificationError.code !== "23505") {
    console.error("[assessments] publish notification failed", notificationError.message);
  }

  after(async () => {
    const userIds = await studentPortalIdsForTeacher(auth.teacherId, assessment.group_id);
    await sendPushToUsers(
      userIds,
      "homework",
      { title, body: body.slice(0, 180), url: `/student/assessments/${id}`, tag: `assessment-${id}` },
      `assessment-published:${id}`
    );
  });

  return Response.json({
    ok: true,
    status: "published",
    published_at: published.published_at,
    questions_count: questionCount,
  });
}
