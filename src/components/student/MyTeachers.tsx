import Link from "next/link";
import { groupMemberships, type StudentMembership } from "@/lib/student-teachers";

/** تنظيم واضح: كل مدرس لوحده، تحته المادة والمجموعات وكود الطالب عنده. */
export default function MyTeachers({ memberships }: { memberships: StudentMembership[] }) {
  const groups = groupMemberships(memberships);
  return (
    <section className="card" aria-label="مدرسيني ومجموعاتي" style={{ marginTop: "1rem" }}>
      <h2>مدرسيني ومجموعاتي</h2>
      <p className="card-sub">كل مدرس لوحده بمادته ومجموعته. كودك عند كل مدرس مكتوب تحت مجموعته، وهتكتبه وقت تسليم الكويز أو الواجب أو الامتحان.</p>
      {groups.length ? (
        <div className="grid" style={{ gap: ".9rem", marginTop: "1rem" }}>
          {groups.map((teacher) => (
            <article key={teacher.teacherId} className="card" style={{ boxShadow: "none" }}>
              <h3>{teacher.teacherName} — {teacher.subject}</h3>
              <div className="grid" style={{ gap: ".6rem", marginTop: ".6rem" }}>
                {teacher.rows.map((row) => (
                  <div key={row.rosterId} style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "center" }}>
                    <span className={`pill ${row.isActive ? "green" : "amber"}`}>{row.groupName}{row.isActive ? "" : " (غير نشطة)"}</span>
                    <span>كودك عند المدرس ده: <b dir="ltr">{row.studentCode}</b></span>
                    <span style={{ marginInlineStart: "auto", display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
                      <Link href="/student/homework" className="btn line sm" style={{ textDecoration: "none" }}>واجبات وكويزات</Link>
                      <Link href="/student/video" className="btn line sm" style={{ textDecoration: "none" }}>محاضرات الفيديو</Link>
                    </span>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p style={{ marginTop: ".8rem" }}>لسه مش مرتبط بمدرس. افتح لينك مجموعة مدرسك وسجّل بياناتك، وبعد موافقته هتظهر هنا المجموعة باسم المدرس والمادة وكودك عنده.</p>
      )}
    </section>
  );
}
