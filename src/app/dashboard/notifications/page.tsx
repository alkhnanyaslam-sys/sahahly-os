import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import {
  broadcastsForTeacher,
  markBroadcastsRead,
  sentNotifications,
} from "@/lib/notifications";
import { formatDateTimeAr } from "@/lib/utils";
import NotificationComposer from "@/components/dashboard/NotificationComposer";
import PageHeader from "@/components/dashboard/PageHeader";
import { SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";

export const dynamic = "force-dynamic";

/**
 * شاشة إشعارات المدرس: إنشاء إشعار داخلي، وقائمة ما أُرسل مع زر واتساب
 * لكل طالب على حدة. لا إرسال تلقائي من السيرفر.
 */
export default async function NotificationsPage() {
  // هواتف الطلاب/الأولياء بيانات طلاب: students.manage بس (grader ممنوع).
  const auth = await requirePermission("students.manage");
  const admin = createAdminClient();

  const [{ data: teacher }, { data: groups }, sent, platformAnnouncements] = await Promise.all([
    admin.from("teachers").select("name, subject").eq("id", auth.teacherId).maybeSingle(),
    admin.from("groups").select("id, name").eq("teacher_id", auth.teacherId).order("name"),
    sentNotifications(auth.teacherId),
    // إعلانات مالك المنصة المستهدفة لهذا المدرس (الكل/المدرسون/خطته).
    broadcastsForTeacher(auth.teacherId).catch(() => []),
  ]);
  // فتح الصفحة = قراءة الإعلانات المعروضة فيها (شارة «جديد» للزيارة دي).
  await markBroadcastsRead(
    auth.teacherId,
    platformAnnouncements.filter((item) => !item.readAt).map((item) => item.id)
  ).catch(() => undefined);

  // مستلمو كل إشعار: كل طلبة المدرس، أو طلبة المجموعة المحددة فقط.
  const { data: students } = await admin
    .from("students")
    .select("name, parent_phone, student_phone, group_id")
    .eq("teacher_id", auth.teacherId)
    .eq("is_active", true);

  const recipients: Record<string, { name: string; phone: string }[]> = {};
  for (const item of sent) {
    const list = (students ?? []).filter((student) =>
      item.audience === "all" ? true : student.group_id === item.groupId
    );
    recipients[item.id] = list
      .map((student) => ({
        name: student.name as string,
        phone: ((student.parent_phone as string) || (student.student_phone as string) || "").trim(),
      }))
      .filter((student) => student.phone.length > 0);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        icon="bell"
        title="الإشعارات"
        subtitle="إشعاراتك بتوصل لطلابك جوه المنصة أول ما يفتحوا. ولو عايز توصّلهم على واتساب، الرسالة هنا جاهزة للنسخ."
      />
      {platformAnnouncements.length > 0 ? (
        <SectionCard
          title="إعلانات المنصة"
          subtitle="المصدر: إدارة نظملي — الإجراء: اقرأها هنا، وفتح الصفحة بيعلّمها كمقروءة"
          icon="bell"
          tone="amber"
          bodyClassName="p-4 sm:p-5"
        >
          <div className="space-y-3">
            {platformAnnouncements.map((item) => (
              <article
                key={item.id}
                className="rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-violet-100 px-2.5 py-1 text-xs font-extrabold text-violet-800 dark:bg-violet-950 dark:text-violet-200">📣 من إدارة نظملي</span>
                  <b className="text-sm text-[light-dark(#0a1e46,#f2f6ff)]">{item.title}</b>
                  {!item.readAt ? <StatusPill tone="danger">جديد</StatusPill> : null}
                  <span className="text-xs text-[light-dark(#64748b,#9db2d4)]">
                    {formatDateTimeAr(item.createdAt)}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        </SectionCard>
      ) : null}
      <NotificationComposer
        teacherName={(teacher?.name as string) ?? "مدرسك"}
        teacherSubject={(teacher?.subject as string) ?? null}
        studentCount={(students ?? []).length}
        groups={(groups ?? []).map((group) => ({ id: group.id as string, name: group.name as string }))}
        sent={sent.map((item) => ({
          id: item.id,
          title: item.title,
          body: item.body,
          audience: item.audience,
          groupName: item.groupName,
          createdAtLabel: formatDateTimeAr(item.createdAt),
          readCount: item.readCount,
        }))}
        recipients={recipients}
      />
    </div>
  );
}
