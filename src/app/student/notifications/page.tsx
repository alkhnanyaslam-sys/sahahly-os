import { requireStudent } from "@/lib/student-auth";
import { notificationsForStudent, teacherContactFor } from "@/lib/notifications";
import NotificationList from "@/components/student/NotificationList";
import StudentSections from "@/components/student/StudentSections";
import StudentSignOut from "@/components/student/StudentSignOut";
import StudentBell from "@/components/student/StudentBell";

export const dynamic = "force-dynamic";

export default async function StudentNotificationsPage() {
  const student = await requireStudent();
  const [items, teacher] = await Promise.all([
    notificationsForStudent(student.userId),
    teacherContactFor(student.userId),
  ]);

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-3xl lg:px-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted">من مدرسك</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">الإشعارات</h1>
        </div>
        <div className="flex items-center gap-2">
          <StudentBell userId={student.userId} />
          <StudentSignOut />
        </div>
      </header>

      <StudentSections variant="bar" />

      <div className="mt-5">
        <NotificationList items={items} teacher={teacher} />
      </div>
    </main>
  );
}
