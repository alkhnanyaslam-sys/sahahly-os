import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatScore } from "@/lib/utils";
import { buildCampPlan, type CampTopic } from "@/lib/camp";
import ExamDateForm from "@/components/students/ExamDateForm";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { subjectLabel } from "@/lib/utils";
import DemoIcon from "@/components/student/DemoIcon";
import { liveTierPrice } from "@/lib/live-pricing";

export const metadata: Metadata = { title: "المعسكر" };
export const dynamic = "force-dynamic";

/**
 * المعسكر: خطة يوم بيوم من أقرب امتحان لكل مادة، مبنية على أخطاء الطالب فعلًا.
 * لو البيانات مش كفاية، الصفحة تقول كده وتقترح خطوة واحدة، مش خطة من الهوا.
 */
export default async function CampPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const now = new Date().toISOString();

  const [examResult, mistakesResult, quizResult] = await Promise.all([
    admin
      .from("student_exam_dates")
      .select("subject, exam_on")
      .eq("user_id", student.userId)
      .order("exam_on", { ascending: true }),
    admin
      .from("student_mistakes")
      .select("subject, topic, times_wrong, times_right, last_seen_at")
      .eq("user_id", student.userId),
    admin
      .from("quiz_sessions")
      .select("subject, status, created_at")
      .eq("user_id", student.userId)
      .in("status", ["submitted", "expired"]),
  ]);

  const exams = examResult.data ?? [];
  const mistakes = mistakesResult.data ?? [];
  const finishedQuizzes = quizResult.data ?? [];

  // تجميع الأخطاء لكل (مادة، موضوع): كم مرة غلط، وكم مرة صح بعدها، والمستحق الآن.
  const topicMap = new Map<string, CampTopic>();
  for (const row of mistakes) {
    const subject = row.subject as string;
    const topic = ((row.topic as string | null) ?? "من غير درس محدد").trim();
    const key = `${subject}::${topic}`;
    const current =
      topicMap.get(key) ?? { subject, topic, wrongs: 0, rights: 0, dueNow: 0 };
    current.wrongs += row.times_wrong ?? 0;
    current.rights += row.times_right ?? 0;
    if ((row.last_seen_at as string) <= now) current.dueNow += 1;
    topicMap.set(key, current);
  }
  const topics = [...topicMap.values()];

  const subjectsWithData = [...new Set([...mistakes.map((m) => m.subject as string), ...finishedQuizzes.map((q) => q.subject as string)])];

  // أقرب امتحان قادم لكل مادة؛ لو فيه أكتر من موعد في نفس المادة نأخذ الأقرب.
  const nearest = new Map<string, string>();
  for (const row of exams) {
    const subject = row.subject as string;
    const examOn = row.exam_on as string;
    const current = nearest.get(subject);
    if (!current || examOn < current) nearest.set(subject, examOn);
  }

  const plans = [...nearest.entries()]
    .map(([subject, examOn]) =>
      buildCampPlan({
        exam: { subject, examOn },
        topics,
        today: new Date(),
        hasFinishedQuiz: finishedQuizzes.some((q) => q.subject === subject),
      })
    )
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const campPrice = await liveTierPrice("student", "camp");
  const upcoming = plans.filter((p) => p.state !== "exam-passed");
  const past = plans.filter((p) => p.state === "exam-passed");

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="tent"
          title="المعسكر"
          description="مراجعة نهائية مركزة قبل الامتحان، يوم بيوم."
          className="mt-5"
        />


      <section className="hero-band blue mb">
        <h2 style={{ fontSize: "1.4rem", fontWeight: 800 }}>معسكر المراجعة النهائية المركزة</h2>
        <p style={{ color: "#d7e6ff", margin: ".4rem 0 1rem" }}>
          14 يوم مراجعة + امتحانات محاكاة كاملة + تصحيح ومتابعة يومية، مبنية على أخطاءك ومواعيد امتحاناتك الحقيقية.
        </p>
        <Link href="/student/billing" className="btn white" style={{ textDecoration: "none" }}>
          اشترك في المعسكر{campPrice ? ` — ${campPrice} ج.م` : ""}
        </Link>
      </section>
      <div className="grid g2">
        {([
          ["calendar", "جدول يومي واضح", "كل يوم مادة بفصولها، من غير تشتيت."],
          ["trophy", "امتحانات محاكاة", "بنفس زمن وأسلوب الامتحان الحقيقي."],
          ["target", "تركيز على أخطائك", "المراجعة مبنية على نقط ضعفك إنت."],
          ["bot", "مساعد مذاكرة", "اسأل في أي وقت وجاوب من البنك الموثّق."],
        ] as const).map(([icon, title, sub]) => (
          <section className="card" key={title}>
            <span style={{ fontSize: "1.6rem" }}><DemoIcon name={icon} /></span>
            <h3 style={{ margin: ".4rem 0 .2rem" }}>{title}</h3>
            <p className="card-sub">{sub}</p>
          </section>
        ))}
      </div>

      <section className="card mt">
        <h3>مواعيد امتحاناتك</h3>
        <p className="card-sub">
          حط تاريخ امتحان كل مادة، والمعسكر يوزّع اللي محتاج تراجعه على الأيام الباقية.
        </p>
        <div style={{ marginTop: ".8rem" }}>
          <ExamDateForm subjects={subjectsWithData} exams={exams} />
        </div>
      </section>

      {upcoming.length === 0 && past.length === 0 ? (
        <section className="card mt">
          <div className="empty">
          <b>لسه مفيش خطة</b>
          <p className="small">
            حدّد موعد امتحان واحد على الأقل، وأول ما يبقى عندك أخطاء مسجلة هنبني الخطة عليها. مفيش خطة
            من غير بيانات، ومش هنألّف لك مواضيع مش من شغلك.
          </p>
          </div>
        </section>
      ) : null}

      <div className="grid" style={{ gap: ".9rem", marginTop: "1rem" }}>
        {upcoming.map((plan) => (
          <section key={subjectLabel(plan.subject)} className="card">
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: ".5rem" }}>
              <h3>{subjectLabel(plan.subject)}</h3>
              <span className="pill amber">
                {formatDateAr(plan.examOn)}{plan.state === "exam-today" ? " · الامتحان النهاردة" : ` · باقي ${formatScore(plan.daysLeft)} يوم`}
              </span>
            </div>

            {plan.state === "exam-today" ? (
              <p className="card-sub" style={{ marginTop: ".7rem" }}>
                الامتحان النهاردة، مفيش وقت لخطة. راجع أخطاءك المستحقة بس، وخلاص.
              </p>
            ) : plan.state === "thin-data" ? (
              <div className="warn-strip" style={{ marginTop: ".8rem" }}>
                <b>البيانات مش كفاية لخطة</b>
                <p>
                  عندك {formatScore(plan.daysLeft)} يوم، لكن لسه مفيش عندنا أخطاء كفاية في {subjectLabel(plan.subject)} عشان
                  نعرف تراجع إيه. اعمل كويز قصير، وبعدها الخطة تتبني على أخطائك الحقيقية.
                </p>
                <Link href="/student/quiz/new" className="btn sm" style={{ marginTop: ".7rem", textDecoration: "none" }}>
                  ابدأ كويز في {subjectLabel(plan.subject)}
                </Link>
              </div>
            ) : (
              <>
                <div className="rows" style={{ marginTop: ".8rem" }}>
                  {plan.days.map((day) => (
                    <div key={day.date} className="row-item">
                      <span className="ric" style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)" }}>
                        <span className="num">{formatScore(day.dayNumber)}</span>
                      </span>
                      <div>
                        <b>{formatDateAr(day.date)}</b>
                        {day.topics.length > 0 ? <span className="sub">{day.topics.join(" · ")}</span> : null}
                        {day.note ? <span className="sub">{day.note}</span> : null}
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", marginTop: "1rem" }}>
                  <Link href="/student/mistakes" className="btn sm" style={{ textDecoration: "none" }}>
                    راجع أخطاءك
                  </Link>
                  <Link href="/student/quiz/new" className="btn line sm" style={{ textDecoration: "none" }}>
                    كويز على درس
                  </Link>
                </div>
              </>
            )}
          </section>
        ))}

        {past.length > 0 ? (
          <section className="card">
            <h3>امتحانات فاتت</h3>
            <div className="rows">
              {past.map((plan) => (
                <div key={`${subjectLabel(plan.subject)}-${plan.examOn}`} className="row-item">
                  <div><b>{subjectLabel(plan.subject)}</b><span className="sub">{formatDateAr(plan.examOn)}</span></div>
                  <span className="end"><span className="pill grey">خلص</span></span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </PageShell>
  );
}
