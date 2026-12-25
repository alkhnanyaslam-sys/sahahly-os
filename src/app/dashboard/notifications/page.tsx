import { Bell } from "lucide-react";
import { requireAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { sentNotifications } from "@/lib/notifications";
import { formatDateTimeAr } from "@/lib/utils";
import NotificationComposer from "@/components/dashboard/NotificationComposer";
import PageHeader from "@/components/dashboard/PageHeader";

export const dynamic = "force-dynamic";

/**
 * شاشة إشعارات المدرس: إنشاء إشعار داخلي، وقائمة ما أُرسل مع زر واتساب
 * لكل طالب على حدة. لا إرسال تلقائي من السيرفر.
 */
export default async function NotificationsPage() {
  const auth = await requireAuth();
  const admin = createAdminClient();

  const [{ data: groups }, sent] = await Promise.all([
    admin.from("groups").select("id, name").eq("teacher_id", auth.teacherId).order("name"),
    sentNotifications(auth.teacherId),
  ]);

  // مستلمو كل إشعار: كل طلبة المدرس، أو طلبة المجموعة المحددة فقط.
  const { data: students } = await admin
    .from("students")
    .select("name, parent_phone, student_phone, group_id")
    .eq("teacher_id", auth.teacherId)
    .eq("is_active", true);

  const recipients: Record<string, { name: string; phone: string }[]> = {};
  for (const item of sent) {
    const list = (students ?? []).filter((student) =>
      item.audience === "all" ? true : student.group_id === null ? false : true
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
        tone="amber"
        title="الإشعارات"
        subtitle="إشعاراتك بتوصل لطلابك جوه المنصة أول ما يفتحوا. ولو عايز توصّلهم على واتساب، الرسالة هنا جاهزة للنسخ."
      />
      <NotificationComposer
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
