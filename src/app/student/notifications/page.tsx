import { requireStudent } from "@/lib/student-auth";
import { notificationsForStudent, teacherContactFor } from "@/lib/notifications";
import NotificationList from "@/components/student/NotificationList";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { Bell } from "lucide-react";
import DemoIcon from "@/components/student/DemoIcon";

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
          icon={Bell} demoIcon="bell"
          tone="blue"
          title="الإشعارات"
          description={items.some((i) => !i.readAt) ? `عندك ${items.filter((i) => !i.readAt).length} إشعارات جديدة` : "كل الإشعارات مقروءة"}
          className="mt-5"
        />


      <div className="x-panel">
        <h3>
          <DemoIcon name="bell" /> إشعاراتك مصنفة
        </h3>
        <p className="card-sub">واجبات ونتائج وغياب واشتراك وإعلانات المنصة — اضغط أي إشعار يوديك للقسم الصح.</p>
        <div className="chips">
          {["الكل", "واجبات", "نتائج", "غياب", "اشتراك", "إعلانات"].map((cat, i) => (
            <span key={cat} className={`chip${i === 0 ? " on" : ""}`}>{cat}</span>
          ))}
        </div>
      </div>
      <div className="mt-5">
        <NotificationList items={items} teacher={teacher} />
      </div>
    </PageShell>
  );
}
