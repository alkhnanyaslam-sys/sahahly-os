import type { Metadata } from "next";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { studentPlanFor } from "@/lib/student-plan";
import { formatDateAr, formatScore, subjectLabel, toArabicDigits } from "@/lib/utils";
import StudyPlanClient from "@/components/student/StudyPlanClient";
import StudyJourneyTimeline, { type JourneyStep } from "@/components/visual/StudyJourneyTimeline";
import { cairoDayKey, cairoKeyOf, dayLabelAr } from "@/components/visual/dates";

export const metadata: Metadata = { title: "خطط المذاكرة" };
export const dynamic = "force-dynamic";

export default async function StudyPlanPage() {
  const student = await requireStudent();
  const admin = createAdminClient();
  const plan = await studentPlanFor(student.userId);

  const { data: materials } = await admin
    .from("student_materials")
    .select("id, file_name")
    .eq("user_id", student.userId)
    .order("created_at", { ascending: false })
    .limit(20);

  const monthly = plan.plan !== "free";
  const since = new Date();
  if (monthly) {
    since.setUTCDate(1);
    since.setUTCHours(0, 0, 0, 0);
  } else {
    since.setTime(0);
  }
  const { count } = await admin
    .from("study_plans")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .gte("created_at", since.toISOString());

  const remaining =
    plan.limits.studyPlansPerMonth === null
      ? null
      : Math.max(0, plan.limits.studyPlansPerMonth - (count ?? 0));

  // خط زمني رحلة المذاكرة من تقدم حقيقي فقط: أحدث خطة محفوظة وأيامها،
  // متقاطعة مع أيام الكويزات المنتهية فعليًا؛ ولو مفيش خطة، آخر نتيجة
  // وأخطاء مستحقة. اليوم اللي عدّى من غير نشاط يظهر «عدّت» بصراحة.
  const todayKey = cairoDayKey();
  const [latestPlanResult, activityResult, dueResult] = await Promise.all([
    admin
      .from("study_plans")
      .select("subject, exam_on, days, created_at")
      .eq("user_id", student.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle(),
    admin
      .from("quiz_sessions")
      .select("subject, score, num_questions, finished_at, created_at")
      .eq("user_id", student.userId)
      .eq("status", "submitted")
      .order("created_at", { ascending: false })
      .limit(200)
      .abortSignal(AbortSignal.timeout(5000))
      .then((r) => r.data ?? [], () => []),
    admin
      .from("student_mistakes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.userId)
      .lte("last_seen_at", new Date().toISOString())
      .abortSignal(AbortSignal.timeout(5000))
      .then((r) => r.count ?? 0, () => 0),
  ]);
  const activityDays = new Set(
    (activityResult as { finished_at: string | null; created_at: string }[]).map((s) =>
      cairoKeyOf(s.finished_at ?? s.created_at)
    )
  );
  const latestQuiz = (activityResult as { subject: string; score: number | null; num_questions: number; created_at: string }[])[0] ?? null;

  const planDays = (() => {
    const raw = (latestPlanResult.data as { days?: unknown } | null)?.days;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (d): d is { date: string; label: string; task: string; kind: string } =>
        typeof d === "object" && d !== null &&
        typeof (d as { date?: unknown }).date === "string" &&
        typeof (d as { task?: unknown }).task === "string"
    );
  })();

  const journeySteps: JourneyStep[] = [];
  if (planDays.length) {
    const past = planDays.filter((d) => d.date < todayKey).slice(-3);
    const todayAndFuture = planDays.filter((d) => d.date >= todayKey).slice(0, 5);
    for (const day of [...past, ...todayAndFuture]) {
      const active = activityDays.has(day.date);
      journeySteps.push({
        state: day.date < todayKey ? (active ? "done" : "missed") : day.date === todayKey ? "current" : "upcoming",
        title: `${day.label} — ${day.task}`,
        sub:
          day.date < todayKey
            ? active
              ? "أنهيت كويز في اليوم ده"
              : "عدّى من غير كويز منتهي مسجل"
            : day.date === todayKey
              ? active
                ? "أنهيت كويز النهاردة — كمّل على نفس الخط"
                : "مهمة النهاردة في خطتك"
              : dayLabelAr(day.date),
        icon: day.kind === "exam" ? "flag" : day.kind === "review" ? "refresh" : "book",
        href: "/student/bank",
        actionLabel: "ابدأ جلسة النهاردة",
      });
    }
    const planRow = latestPlanResult.data as unknown as { exam_on?: string; subject?: string } | null;
    const examOn = planRow?.exam_on;
    if (examOn && examOn > todayKey && !todayAndFuture.some((d) => d.date === examOn)) {
      journeySteps.push({
        state: "upcoming",
        title: `يوم الامتحان — ${planRow?.subject ?? ""}`,
        sub: dayLabelAr(examOn),
        icon: "flag",
      });
    }
  } else {
    if (latestQuiz) {
      journeySteps.push({
        state: "done",
        title: `آخر كويز: ${subjectLabel(latestQuiz.subject)}`,
        sub: `${formatDateAr(latestQuiz.created_at)} • نتيجتك ${formatScore(latestQuiz.score)} من ${formatScore(latestQuiz.num_questions)}`,
        icon: "trophy",
      });
    }
    if (dueResult > 0) {
      journeySteps.push({
        state: "current",
        title: `راجع أخطاءك المستحقة (${toArabicDigits(dueResult)})`,
        sub: "أسئلة من كويزاتك السابقة رجع ميعاد مراجعتها",
        icon: "target",
        href: "/student/mistakes",
        actionLabel: "ابدأ المراجعة",
      });
    } else if (latestQuiz) {
      journeySteps.push({
        state: "current",
        title: "كويز جديد يثبّت تقدمك",
        sub: "مفيش أخطاء مستحقة دلوقتي — خطوتك الجاية تدريب جديد",
        icon: "bolt",
        href: "/student/quiz/new",
        actionLabel: "ابدأ كويز",
      });
    }
    if (journeySteps.length) {
      journeySteps.push({
        state: "upcoming",
        title: "اعمل خطة لحد يوم الامتحان",
        sub: "من النموذج اللي تحت، وهتظهر خطواتها هنا يوم بيوم",
        icon: "calendar",
      });
    }
  }

  return (
    <PageShell>
      <StudentSections variant="bar" />
      <PageHeader demoIcon="calendar"
          title="خطط المذاكرة"
          description="خطة الأسبوع دي مبنية على تقدمك وموعد امتحانك."
          className="mt-5"
        />
        {remaining !== null ? (
          <p className="small muted" style={{ marginBottom: "1rem" }}>
            عندك {toArabicDigits(remaining)} خطة متبقية على {plan.label}.
          </p>
        ) : null}
      <StudyJourneyTimeline
        title="رحلة مذاكرتك"
        sub={
          planDays.length
            ? "خطوات خطتك الحالية، وحالة كل يوم من نشاطك الفعلي."
            : "من آخر نتائجك وخطوتك الجاية — من غير أي خطوات مخترعة."
        }
        steps={journeySteps}
        emptyText="رحلتك لسه في أولها: مفيش خطة ولا كويزات منتهية لحد دلوقتي. اعمل خطتك الأولى من النموذج اللي تحت، أو ابدأ كويز سريع وخطواتك هتظهر هنا."
        emptyHref="/student/quiz/new"
        emptyAction="ابدأ أول كويز"
      />
      <StudyPlanClient
        materials={(materials ?? []) as { id: string; file_name: string }[]}
        planLabel={plan.label}
        remaining={remaining}
      />
    </PageShell>
  );
}
