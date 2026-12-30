import type { Metadata } from "next";
import { requireStudent } from "@/lib/student-auth";
import JoinTeacherForm from "@/components/student/JoinTeacherForm";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import DemoIcon from "@/components/student/DemoIcon";
import MyTeachers from "@/components/student/MyTeachers";
import { membershipsForStudent } from "@/lib/student-teachers";

export const metadata: Metadata = { title: "الانضمام لمدرس" };
export const dynamic = "force-dynamic";

export default async function StudentJoinTeacherPage() {
  const student = await requireStudent();
  const memberships = await membershipsForStudent(student.userId).catch(() => []);
  return (
    <PageShell width="focus">
      <div className="x-panel" id="x-join-link">
        <h3>
          <DemoIcon name="link" /> عندك رابط انضمام مجموعة؟
        </h3>
        <p className="card-sub">
          المدرس بيبعتلك رابط مجموعته واتساب أو QR في السنتر. افتحه واطلب الانضمام، وهو يوافق من
          عنده. ده غير كود البرومو بتاع الخصم.
        </p>
        <a href="#join-form" className="btn sm teal" style={{ textDecoration: "none" }}>
          <DemoIcon name="eye" /> الصق رابط مجموعتك هنا
        </a>
      </div>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="users" title="الانضمام لمدرس"
        description="المدرس بيشارك معاك رابط دعوة مجموعته — الصقه هنا واطلب الانضمام، وهو يوافق من عنده." className="mt-5" />
      <section className="card mb" id="join-form" aria-label="رابط الدعوة">
        <h3>عندك رابط دعوة؟</h3>
        <p className="card-sub">
          ده رابط المجموعة الخاص بمدرسك: بيوصّل طلبك عنده مباشرة. كود البرومو بتاع الخصم
          مكانه صفحة الاشتراك عند الدفع، مش هنا.
        </p>
        <div style={{ marginTop: ".9rem" }}>
          <JoinTeacherForm />
        </div>
        <p className="card-sub" style={{ marginTop: "1rem" }}>
          معكش رابط؟ اطلبه من مدرسك على واتساب، هو اللي بيولّده من حسابه.
        </p>
      </section>
      <MyTeachers memberships={memberships} />
    </PageShell>
  );
}
