import { requireStudent } from "@/lib/student-auth";
import { notificationsForStudent, teacherContactFor } from "@/lib/notifications";
import NotificationList from "@/components/student/NotificationList";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { Bell } from "lucide-react";
import StudentSignOut from "@/components/student/StudentSignOut";

export const dynamic = "force-dynamic";

export default async function StudentNotificationsPage() {
  const student = await requireStudent();
  const [items, teacher] = await Promise.all([
    notificationsForStudent(student.userId),
    teacherContactFor(student.userId),
  ]);

  return (
    <PageShell width="focus">
      <StudentSections variant="bar" />
      <PageHeader
          icon={Bell}
          tone="blue"
          title="الإشعارات"
          description="رسائل مدرسك وتنبيهاتك في مكان واحد."
          className="mt-5"
        />


      <div className="mt-5">
        <NotificationList items={items} teacher={teacher} />
      </div>
    </PageShell>
  );
}
