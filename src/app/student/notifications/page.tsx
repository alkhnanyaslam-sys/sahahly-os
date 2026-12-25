import { requireStudent } from "@/lib/student-auth";
import { notificationsForStudent, teacherContactFor } from "@/lib/notifications";
import NotificationList from "@/components/student/NotificationList";
import { PageShell } from "@/components/student/StudentUI";

export const dynamic = "force-dynamic";

export default async function StudentNotificationsPage() {
  const student = await requireStudent();
  const [items, teacher] = await Promise.all([
    notificationsForStudent(student.userId),
    teacherContactFor(student.userId),
  ]);

  return (
    <PageShell width="focus">
      <NotificationList items={items} teacher={teacher} />
    </PageShell>
  );
}
