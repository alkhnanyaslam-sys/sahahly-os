import { ProgressCircle } from "@/components/magic/Magic";
import type { Metadata } from "next";
import Link from "next/link";

import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatScore, subjectLabel, dueReviewSentence } from "@/lib/utils";
import ReviewCard from "@/components/students/ReviewCard";
import { PageShell } from "@/components/student/StudentUI";
import DemoIcon, { DemoExplorer } from "@/components/student/DemoIcon";
import { personalizationFor } from "@/lib/student-personalization";
import { DemoSpark, SubjectCard } from "@/components/student/DemoBodies";
import InstallApp from "@/components/InstallApp";
import { DarkToggleButton, StudentTourButton } from "@/components/student/DemoControls";
import { studyStreak } from "@/lib/streak";

export const metadata: Metadata = { title: "النهاردة" };
export const dynamic = "force-dynamic";

/**
 * شاشة الطالب الأولى: شيء واحد أفعله الآن، ثم موقفي في سطر.
 * لو مفيش أخطاء مستحقة، الشاشة تعرض الخطوة الجاية بدل ثلاث بطاقات فاضية.
 */
export default async function StudentTodayPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const now = new Date().toISOString();

  const [dueResult, lastQuizResult, studentRowResult] = await Promise.all([
    admin
      .from("student_mistakes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .lte("last_seen_at", now)
      .abortSignal(AbortSignal.timeout(5000)),
    admin
      .from("quiz_sessions")
      .select("id, subject, score, status, created_at, num_questions")
      .eq("user_id", student.userId)
      .eq("status", "submitted")
      .not("score", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle(),
    admin
      .from("students")
      .select("id")
      .eq("portal_user_id", student.userId)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle<{ id: string }>(),
  ]);
  const studentRow = studentRowResult.data;

  const lessons = studentRow
    ? ((await (
        admin.from("student_lessons") as unknown as {
          select: (columns: string) => {
            eq: (column: string, value: string) => {
              order: (column: string, options: { ascending: boolean }) => Promise<{
                data: { id: string; subject: string; starts_at: string; duration_minutes: number; place: string | null; weekday: number }[] | null;
              }>;
            };
          };
        }
      )
        .select("id, subject, starts_at, duration_minutes, place, weekday")
        .eq("student_id", studentRow.id)
        .order("starts_at", { ascending: true })).data ?? [])
    : [];

  // الجدول مخزّن بالسبت = 0، وgetDay بيبدأ بالأحد = 0.
  const todayIndex = (new Date().getDay() + 1) % 7;
  const todayLessons = lessons.filter((lesson) => lesson.weekday === todayIndex);
  const nextLesson = lessons.find((lesson) => lesson.weekday !== todayIndex) ?? null;

  const [personalization, sessionsResult, mistakeSubjectsResult, chapterSessionsResult] = await Promise.all([
    personalizationFor(student.userId).catch(() => null),
    admin
      .from("quiz_sessions")
      .select("subject, score, num_questions, created_at")
      .eq("user_id", student.userId)
      .eq("status", "submitted")
      .not("score", "is", null)
      .order("created_at", { ascending: false })
      .limit(100)
      .abortSignal(AbortSignal.timeout(5000))
      .then((r) => r.data ?? [], () => []),
    admin
      .from("student_mistakes")
      .select("subject")
      .eq("user_id", student.userId)
      .lte("last_seen_at", now)
      .limit(500)
      .abortSignal(AbortSignal.timeout(5000))
      .then((r) => r.data ?? [], () => []),
    // وسام إكمال الفصل: مفيش جدول إكمال فصل صريح، فالتعريف من
    // نتائج الكويزات الحقيقية — الفصل مكتمل لما الطالب سلّم كويز
    // فصل واحد (quiz_sessions: submitted + score + topic مسجّل)،
    // وكل (مادة + فصل) بيتحسب مرة واحدة مهما اتكرر الكويز. كويزات
    // المنهج كله/متعددة الفصول topic بتاعها null فما بتديش وسام.
    // استعلام خفيف بأعمدة قليلة على فهرس (user_id, created_at).
    admin
      .from("quiz_sessions")
      .select("subject, topic, finished_at, created_at")
      .eq("user_id", student.userId)
      .eq("status", "submitted")
      .not("score", "is", null)
      .not("topic", "is", null)
      .order("created_at", { ascending: false })
      .limit(500)
      .abortSignal(AbortSignal.timeout(5000))
      .then((r) => r.data ?? [], () => []),
  ]);
  const chapterSessions = (chapterSessionsResult as { subject: string; topic: string | null; finished_at: string | null; created_at: string }[])
    .filter((row) => (row.topic ?? "").trim().length > 0);
  const completedChapters = new Set(chapterSessions.map((row) => `${row.subject}\u0000${(row.topic ?? "").trim()}`)).size;
  const latestChapterBadge = chapterSessions[0] ?? null;
  const finished = sessionsResult as { subject: string; score: number; num_questions: number; created_at: string }[];
  const streak = studyStreak(finished.map((q) => q.created_at));
  const answered = finished.reduce((sum, q) => sum + (q.num_questions ?? 0), 0);
  const correct = finished.reduce((sum, q) => sum + (q.score ?? 0), 0);
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : null;
  const bySubject = new Map<string, { score: number; total: number }>();
  for (const q of finished) {
    const cur = bySubject.get(q.subject) ?? { score: 0, total: 0 };
    cur.score += q.score ?? 0;
    cur.total += q.num_questions ?? 0;
    bySubject.set(q.subject, cur);
  }
  const bestSubject = [...bySubject.entries()]
    .filter(([, v]) => v.total > 0)
    .sort((a, b) => b[1].score / b[1].total - a[1].score / a[1].total)[0];
  const mistakeChips = [...(mistakeSubjectsResult as { subject: string }[]).reduce(
    (map, row) => map.set(row.subject, (map.get(row.subject) ?? 0) + 1),
    new Map<string, number>()
  ).entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
  const firstName = student.fullName.trim().split(/\s+/)[0] ?? student.fullName;
  const subjects = personalization?.subjectNames ? [...personalization.subjectNames] : [];
  const due = dueResult.count ?? 0;
  const dueLabel = dueReviewSentence(due);
  const lastQuiz = lastQuizResult.data;
  const hasDue = due > 0;

  return (
    <PageShell>
      {/* x-quick الديمو في «النهاردة» */}
      <div className="x-quick" id="x-student-quick">
        <StudentTourButton />
        <Link href="/student/billing" className="ghost-btn" style={{ textDecoration: "none" }}>
          <DemoIcon name="crown" /> الأسعار
        </Link>
        <InstallApp variant="ghost" label="تثبيت كتطبيق" />
        <DarkToggleButton />
      </div>

      {/* dash-hero الديمو حرفيًا */}
      <section className="dash-hero">
        <div>
          <h1>
            أهلًا بعودتك يا {firstName}،
            <br />
            <span className="hl">نكمّل</span> من حيث توقفنا
          </h1>
          <p>
            رحلتك منظمة خطوة بخطوة، وكل موادك مفتوحة أمامك من أول يوم
            {personalization?.gradeName
              ? ` — ${personalization.gradeName}${personalization.trackName ? ` • ${personalization.trackName}` : ""}`
              : ""}
            .
          </p>
          <div className="hero-btns">
            <Link href="/student/bank" className="btn nz-magic-shine" style={{ textDecoration: "none" }}>
              أكمل الدرس الحالي <DemoIcon name="arrow" />
            </Link>
            <Link href="/student/study-plan" className="btn line" style={{ textDecoration: "none" }}>
              <DemoIcon name="calendar" /> خطة هذا الأسبوع
            </Link>
          </div>
        </div>
        <div className="explorer-box">
          <DemoExplorer width={420} />
        </div>
      </section>

      <div className="dash-3">
        {/* النهاردة */}
        <section className="card nz-magic-spot">
          <div className="card-head">
            <span className="h-ic" style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)" }}>
              <DemoIcon name="calendar" />
            </span>
            <div>
              <h3>النهاردة</h3>
              <p className="card-sub">مهامك لليوم — بالترتيب</p>
            </div>
            <Link href="/student/study-plan" className="link" style={{ textDecoration: "none" }}>
              عرض الكل <DemoIcon name="arrow" />
            </Link>
          </div>
          <div
            role="status"
            aria-label={streak > 0 ? `سلسلة مذاكرة ${streak} يوم متتالي` : "ابدأ سلسلة مذاكرتك النهاردة"}
            style={{
              display: "flex",
              alignItems: "center",
              gap: ".55rem",
              margin: "0 0 .8rem",
              padding: ".6rem .85rem",
              borderRadius: 13,
              background: streak > 0 ? "var(--d-amber-soft)" : "var(--d-blue-soft)",
              color: streak > 0 ? "#92600d" : "var(--d-blue-d)",
              fontWeight: 800,
              fontSize: ".92rem",
            }}
          >
            <DemoIcon name="bolt" />
            {streak > 0 ? (
              <span>
                سلسلة <span className="num">{streak}</span>{" "}
                {streak === 1 ? "يوم" : streak === 2 ? "يومين" : "أيام"} مذاكرة متتالية — كمّل النهاردة
              </span>
            ) : (
              <span>ابدأ سلسلتك النهاردة: كويز واحد يبدأ العدّ</span>
            )}
          </div>
          <div className={`task-row${hasDue ? "" : " done"}`}>
            <span className="ck">{hasDue ? null : <DemoIcon name="check" />}</span>
            <div>
              <b>{hasDue ? dueLabel : "مراجعة أخطاءك"}</b>
              <span className="sub">{hasDue ? "راجع اللي مستحق قبل أي درس جديد" : "مفيش أخطاء مستحقة النهاردة"}</span>
            </div>
            <span className="end">
              <Link href="/student/mistakes" className="mini-btn" style={{ textDecoration: "none" }}>
                {hasDue ? "ابدأ" : "متابعة"} <DemoIcon name="arrow" />
              </Link>
            </span>
          </div>
          <div className="task-row">
            <span className="ck" />
            <div>
              <b>{todayLessons.length ? `درس ${todayLessons[0]!.subject}` : "كويز سريع"}</b>
              <span className="sub">
                {todayLessons.length
                  ? `${todayLessons[0]!.starts_at.slice(0, 5)}${todayLessons[0]!.place ? ` • ${todayLessons[0]!.place}` : ""}`
                  : nextLesson
                    ? `مفيش درس النهاردة · الجاي ${nextLesson.subject}`
                    : "اختار مادة وابدأ فورًا"}
              </span>
            </div>
            <span className="end">
              <Link href={todayLessons.length ? "/student/lessons" : "/student/quiz/new"} className="mini-btn" style={{ textDecoration: "none" }}>
                ابدأ <DemoIcon name="arrow" />
              </Link>
            </span>
          </div>
          <div className="task-row">
            <span className="ck" />
            <div>
              <b>اختبار قصير</b>
              <span className="sub">من بنك الأسئلة • شرح فوري</span>
            </div>
            <span className="end">
              <Link href="/student/bank" className="mini-btn" style={{ textDecoration: "none" }}>
                ابدأ <DemoIcon name="arrow" />
              </Link>
            </span>
          </div>
          <div style={{display:"flex",justifyContent:"center",marginTop:".6rem"}}><ProgressCircle pct={hasDue ? 0 : 33} label="تقدم مهام اليوم" /></div>
          <div className="day-progress">
            <div className="lbl2">
              <span>{hasDue ? "0" : "1"} من 3 مهام مكتملة اليوم</span>
              <span>
                <DemoIcon name="spark" /> خطوة صغيرة تصنع فرقًا كبيرًا
              </span>
            </div>
            <div className="bar">
              <i style={{ width: hasDue ? "0%" : "33%", background: "var(--d-blue)" }} />
            </div>
          </div>
        </section>

        {/* رحلة اليوم: مسار منقط حرفي من الديمو */}
        <section className="card journey">
          <div className="card-head">
            <div>
              <h3>رحلة اليوم</h3>
              <p className="card-sub">مسار واضح حسب المواد، تقدّم بالترتيب اللي يناسبك</p>
            </div>
            <Link href="/student/study-plan" className="link" style={{ textDecoration: "none" }}>
              عرض المسار الكامل <DemoIcon name="arrow" />
            </Link>
          </div>
          <svg className="jpath" viewBox="0 0 560 300" preserveAspectRatio="none" aria-hidden="true">
            <path d="M500 40 C400 10 330 60 380 105 C430 150 330 175 250 150 C165 124 120 185 190 225 C255 262 380 240 470 272" fill="none" stroke="#b9cdf3" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 12" />
            <path d="M500 40 C430 18 380 40 392 78" fill="none" stroke="#0bb39a" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 12" />
          </svg>
          <Link className="jnode" style={{ top: 78, insetInlineStart: "4%", textDecoration: "none" }} href="/student/bank">
            <span className="jic" style={{ background: "var(--d-green-soft)", color: "var(--d-green)" }}>
              <DemoIcon name="check" />
            </span>
            <span>
              بنك الأسئلة<small>مواد ← فصول ← إعدادات</small>
            </span>
          </Link>
          <div className="j-now" style={{ top: 142, insetInlineStart: "28%" }}>
            <span className="fx">f(x)</span>
            <span className="jcard">
              <span className="here">أنت هنا الآن</span>
              <b>{hasDue ? dueLabel : "كويز جديد"}</b>
              <small>{lastQuiz ? `آخر نتيجة: ${subjectLabel(lastQuiz.subject)} ${formatScore(lastQuiz.score)} من ${formatScore(lastQuiz.num_questions)}` : "ابدأ أول كويز ليك"}</small>
              <Link href={hasDue ? "/student/mistakes" : "/student/quiz/new"} className="mini-btn solid" style={{ textDecoration: "none" }}>
                أكمل الآن <DemoIcon name="arrow" />
              </Link>
            </span>
          </div>
          <Link className="jnode" style={{ top: 272, insetInlineStart: "4%", textDecoration: "none" }} href="/student/lessons">
            <span className="jic" style={{ background: "var(--d-teal-soft)", color: "var(--d-teal-d)" }}>
              <DemoIcon name="flask" />
            </span>
            <span>
              دروسي<small>{todayLessons.length ? `${todayLessons.length} درس النهاردة` : "جدول دروسك"}</small>
            </span>
          </Link>
          <Link className="jnode j-quiz" style={{ bottom: 14, insetInlineStart: "4%", textDecoration: "none" }} href="/student/quiz/new">
            <span className="jic" style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)" }}>
              <DemoIcon name="doc" />
            </span>
            <span>
              اختبار قصير<small>مراجعة سريعة • 15 دقيقة</small>
            </span>
          </Link>
          <Link className="jnode" style={{ bottom: 80, insetInlineEnd: "3%", textDecoration: "none" }} href="/student/ministry-practice">
            <span className="jic" style={{ background: "var(--d-violet-soft)", color: "var(--d-violet-d)" }}>
              <DemoIcon name="shield" />
            </span>
            <span>
              تدريب على امتحانات الوزارة<small>أسئلة بنظام الامتحان الحديث</small>
            </span>
          </Link>
          <Link className="jnode j-mistakes" style={{ bottom: 16, insetInlineEnd: "10%", textDecoration: "none" }} href="/student/mistakes">
            <span className="jic" style={{ background: "#fdf3e0", color: "#92600d" }}>
              <DemoIcon name="brain" />
            </span>
            <span>
              مراجعة الأخطاء<small>من اختباراتك السابقة</small>
            </span>
          </Link>
        </section>

        {/* أخطائي */}
        <section className="card">
          <div className="card-head">
            <span className="h-ic" style={{ background: "var(--d-violet)", color: "#fff" }}>
              <DemoIcon name="target" />
            </span>
            <div>
              <h3>أخطائي</h3>
              <p className="card-sub">لخطتك لليوم — بالترتيب</p>
            </div>
            <span className="pill violet" style={{ marginInlineStart: "auto" }}>
              <span className="num">{due}</span> أسئلة
            </span>
          </div>
          <div style={{ border: "1px solid var(--d-line2)", borderRadius: 13, padding: ".9rem 1rem", color: "var(--d-muted)", fontSize: ".93rem" }}>
            {hasDue
              ? "أسئلة من اختباراتك السابقة تحتاج مراجعة سريعة."
              : "كل أخطاءك متراجعة. أي سؤال تغلط فيه في كويز جاي هيتحفظ هنا ويرجع لك في ميعاد مراجعته."}
          </div>
          {mistakeChips.length ? (
            <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", margin: ".85rem 0" }}>
              {mistakeChips.map(([subject, count], idx) => (
                <span key={subject} className={`pill ${idx === 0 ? "teal" : "blue"}`}>
                  {subjectLabel(subject)} × <span className="num">{count}</span>
                </span>
              ))}
              <span className="pill grey">
                المجموع <span className="num">{due}</span>
              </span>
            </div>
          ) : null}
          <Link href="/student/mistakes" className="btn line block" style={{ marginTop: ".85rem", textDecoration: "none" }}>
            ابدأ المراجعة <DemoIcon name="arrow" />
          </Link>
          {lastQuiz ? (
            <div className="rows" style={{ marginTop: ".6rem" }}>
              <div className="row-item">
                <span className="ric" style={{ background: "var(--d-amber-soft)", color: "#92600d" }}>
                  <DemoIcon name="trophy" />
                </span>
                <div>
                  <b>آخر نتيجة: {subjectLabel(lastQuiz.subject)}</b>
                  <span className="sub">{formatDateAr(lastQuiz.created_at)}</span>
                </div>
                <span className="end">
                  <b className="num">{formatScore(lastQuiz.score)}</b>
                  <span className="sub" style={{ display: "block" }}>من {formatScore(lastQuiz.num_questions)}</span>
                </span>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {/* موادي */}
      <div className="sec-title">
        <div>
          <h2>موادي — كلها مفتوحة</h2>
          <p className="small muted">جميع المواد متاحة لك الآن، بدون قفل</p>
        </div>
        <Link href="/student/material" className="link" style={{ textDecoration: "none" }}>
          عرض كل المواد <DemoIcon name="arrow" />
        </Link>
      </div>
      {subjects.length ? (
        <div className="subjects-grid">
          {subjects.map((subject) => (
            <SubjectCard key={subject} name={subject} href="/student/bank" />
          ))}
        </div>
      ) : (
        <section className="card">
          <div className="empty">
            <span className="eic" aria-hidden="true"><DemoIcon name="book" /></span>
            موادك هتظهر هنا أول ما بيانات صفك تتأكد.
          </div>
        </section>
      )}

      {/* dash-bottom الديمو */}
      <div className="dash-bottom mt">
        <section className="card">
          <div className="card-head">
            <span className="h-ic" style={{ background: "var(--d-teal-soft)", color: "var(--d-teal-d)" }}>
              <DemoIcon name="tent" />
            </span>
            <div>
              <h3>المعسكر</h3>
              <p className="card-sub">خطة مكثفة قصيرة المدى للمراجعة المركزة قبل الامتحانات.</p>
            </div>
          </div>
          <Link href="/student/camp" className="btn teal block sm" style={{ textDecoration: "none" }}>
            ادخل المعسكر <DemoIcon name="arrow" />
          </Link>
        </section>
        <section className="card">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            <div>
              <div className="card-head">
                <span className="h-ic" style={{ background: "var(--d-blue)", color: "#fff" }}>
                  <DemoIcon name="bolt" />
                </span>
                <div>
                  <h3>كويز جديد</h3>
                  <p className="card-sub">أنشئ كويزًا سريعًا من أي درس</p>
                </div>
              </div>
              <Link href="/student/quiz/new" className="btn block sm" style={{ textDecoration: "none" }}>
                إنشاء كويز
              </Link>
            </div>
            <div>
              <div className="card-head">
                <span className="h-ic" style={{ background: "var(--d-violet)", color: "#fff" }}>
                  <DemoIcon name="database" />
                </span>
                <div>
                  <h3>بنك المذاكرة</h3>
                  <p className="card-sub">أسئلة مصنفة بالدرس والمستوى، وشرح لكل فكرة.</p>
                </div>
              </div>
              <Link href="/student/chat" className="btn line block sm" style={{ textDecoration: "none" }}>
                <DemoIcon name="send" /> اكتب سؤالك هنا…
              </Link>
            </div>
          </div>
        </section>
        <section className="card">
          <div className="card-head">
            <span className="h-ic" style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)" }}>
              <DemoIcon name="calendar" />
            </span>
            <div>
              <h3>خطط المذاكرة وجدول المراجعة</h3>
            </div>
          </div>
          <div className="task-row">
            <span className="ck" style={{ border: 0, color: "var(--d-blue)" }}>
              <DemoIcon name="calendar" />
            </span>
            <div>
              <b>خطة هذا الأسبوع</b>
              <span className="sub">توزيع متوازن حسب الأهداف</span>
            </div>
            <span className="end">
              <Link href="/student/study-plan" className="mini-btn" style={{ textDecoration: "none" }}>
                عرض الخطة <DemoIcon name="arrow" />
              </Link>
            </span>
          </div>
          <div className="task-row">
            <span className="ck" style={{ border: 0, color: "var(--d-teal-d)" }}>
              <DemoIcon name="clock" />
            </span>
            <div>
              <b>جدول المراجعة</b>
              <span className="sub">مواعيد ذكية حسب تقدمك</span>
            </div>
            <span className="end">
              <Link href="/student/review-week" className="mini-btn" style={{ textDecoration: "none" }}>
                عرض الجدول <DemoIcon name="arrow" />
              </Link>
            </span>
          </div>
        </section>
        <section className="card" style={{ textAlign: "center" }}>
          <span
            className="h-ic"
            style={{ background: "var(--d-navy)", color: "#fff", width: 64, height: 64, borderRadius: 18, display: "grid", placeItems: "center", margin: "0 auto .6rem" }}
          >
            <DemoIcon name="grad" />
          </span>
          <h3>تدريب على أسئلة الوزارة</h3>
          <p className="card-sub" style={{ margin: ".35rem 0 .8rem" }}>
            نماذج رسمية بنظام الامتحان الحديث، مع تصحيح وتفسير للإجابات.
          </p>
          <Link href="/student/ministry-practice" className="btn block sm" style={{ textDecoration: "none" }}>
            ابدأ تدريبًا جديدًا <DemoIcon name="arrow" />
          </Link>
          <Link href="/student/exam-round" className="ghost-btn" style={{ marginTop: ".55rem", border: 0, textDecoration: "none" }}>
            <DemoIcon name="clipboard" /> جولة امتحان: تجربة محاكاة كاملة
          </Link>
        </section>
      </div>

      {/* metrics الديمو بأرقام حقيقية من جلسات الطالب */}
      <div className="metrics mt">
        <div className="metric">
          <span className="k"><DemoIcon name="doc" /> أسئلة حلّيتها</span>
          <div className="v num">{answered.toLocaleString("en-US")}</div>
          <span className="delta">في كويزاتك المنتهية</span>
          <DemoSpark color="#1457e6" />
        </div>
        <div className="metric">
          <span className="k"><DemoIcon name="target" /> دقة الإجابات</span>
          <div className="v num">{accuracy !== null ? `٪${accuracy}` : "—"}</div>
          <span className="delta">{accuracy !== null ? "من كل إجاباتك" : "ابدأ أول كويز"}</span>
          <DemoSpark color="#0bb39a" />
        </div>
        <div className="metric">
          <span className="k"><DemoIcon name="clock" /> كويزات منتهية</span>
          <div className="v num">{finished.length}</div>
          <span className="d muted">آخر 100 كويز</span>
          <DemoSpark color="#7b5cff" />
        </div>
        <div className="metric">
          <span className="k"><DemoIcon name="trophy" /> أفضل مادة</span>
          <div className="v" style={{ fontSize: "1.3rem", paddingTop: ".35rem" }}>
            {bestSubject ? subjectLabel(bestSubject[0]) : "—"}
          </div>
          <span className="d muted">
            {bestSubject
              ? `دقة ٪${Math.round((bestSubject[1].score / bestSubject[1].total) * 100)}`
              : "لسه مفيش نتائج"}
          </span>
          <DemoSpark color="#f2a93b" />
        </div>
      </div>

      {/* وسام إكمال الفصل: إضافة بعد جسم الديمو كاملًا (زي مراجعة
          الأخطاء تحت) عشان تسلسل النهاردة يفضل حرفيًا. بلا أي حركة،
          فهو آمن مع prefers-reduced-motion بطبيعته. */}
      <section className="card mt" aria-label="أوسمة الفصول">
        <div className="card-head">
          <span className="h-ic" style={{ background: "var(--d-amber-soft)", color: "#92600d" }}>
            <DemoIcon name="trophy" />
          </span>
          <div>
            <h3>أوسمة الفصول</h3>
            <p className="card-sub">وسام لكل فصل تخلّص كويزه وتسلّمه</p>
          </div>
          {latestChapterBadge ? (
            <span className="pill amber" style={{ marginInlineStart: "auto" }}>
              الفصول المكتملة <span className="num">{completedChapters}</span>
            </span>
          ) : null}
        </div>
        {latestChapterBadge ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: ".75rem", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <b>
                أحدث وسام: {subjectLabel(latestChapterBadge.subject)} — {(latestChapterBadge.topic ?? "").trim()}
              </b>
              <span className="sub" style={{ display: "block", color: "var(--d-muted)", fontSize: ".93rem" }}>
                أكملته {formatDateAr(latestChapterBadge.finished_at ?? latestChapterBadge.created_at)} · برافو، كمّل على نفس الإيقاع
              </span>
            </div>
            <Link href="/student/bank" className="mini-btn" style={{ textDecoration: "none" }}>
              فصل جديد <DemoIcon name="arrow" />
            </Link>
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: ".75rem", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <b>أكمل أول فصل وخد أول وسام</b>
              <span className="sub" style={{ display: "block", color: "var(--d-muted)", fontSize: ".93rem" }}>
                اختار مادة وفصلًا واحدًا من بنك الأسئلة، سلّم الكويز، ووسامك هيظهر هنا.
              </span>
            </div>
            <Link href="/student/bank" className="btn sm" style={{ textDecoration: "none" }}>
              ابدأ من بنك الأسئلة <DemoIcon name="arrow" />
            </Link>
          </div>
        )}
      </section>

      {/* مراجعة الأخطاء المستحقة بعد جسم الديمو كاملًا، عشان تسلسل
          النهاردة يفضل حرفيًا: hero ← dash-3 ← موادي ← dash-bottom ← metrics */}
      {hasDue ? (
        <div id="review" className="mt" style={{ scrollMarginTop: "5rem" }}>
          <ReviewCard initialDue={due} />
        </div>
      ) : null}
    </PageShell>
  );
}
