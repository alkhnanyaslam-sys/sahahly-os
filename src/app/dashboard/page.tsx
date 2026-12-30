import { Meteors, NumberTicker, ProgressCircle } from "@/components/magic/Magic";
import Link from "next/link";
import { AvatarInitials, EmptyState, IconTile, ProgressBar, SectionCard, StatusPill, type TeacherTone } from "@/components/dashboard/TeacherUI";
import CollectionRing from "@/components/dashboard/CollectionRing";
import { DemoMetric, TeacherHomeQuick, TeacherWaStrip } from "@/components/dashboard/TeacherDemo";
import DemoExplorer from "@/components/dashboard/DemoExplorer";
import DemoIcon, { type DemoIconName } from "@/components/dashboard/DemoIcon";
import TeacherMiniCalendar, { type CalendarEvent } from "@/components/visual/TeacherMiniCalendar";
import { addDaysKey, cairoDayKey, cairoKeyOf, saturdayIndex } from "@/components/visual/dates";
import { createAdminClient } from "@/lib/supabase/server";
import { teacherQuota } from "@/lib/teacher-usage";
import { hasPermission, requirePermission } from "@/lib/auth";
import {
  currentMonthKey,
  todayKey,
  formatDateTimeAr,
  formatMonthLabel,
  formatNumber,
  formatScore,
  toArabicDigits,
} from "@/lib/utils";
import TeacherSubjectLockNotice from "@/components/dashboard/TeacherSubjectLockNotice";
import { teacherSubjectPageViolation } from "@/lib/teacher-subject-lock-server";

export const dynamic = "force-dynamic";

interface TrendPoint {
  label: string;
  present: number;
  total: number;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string; language?: string }>;
}) {
  const auth = await requirePermission("dashboard.view");
  const subjectViolation = await teacherSubjectPageViolation(
    auth.teacherId,
    await searchParams
  );
  if (subjectViolation) {
    return (
      <TeacherSubjectLockNotice title="الرئيسية" message={subjectViolation} backHref="/dashboard" />
    );
  }
  const admin = createAdminClient();
  const teacherId = auth.teacherId;
  const month = currentMonthKey();

  const canReview = hasPermission(auth.role, "grading.review");
  const canSeePayments = hasPermission(auth.role, "payments.manage");
  const canSeeStudents = hasPermission(auth.role, "students.manage");
  const canSeeAnalytics = hasPermission(auth.role, "analytics.view");

  // الموجة الأولى: ما لا يعتمد على غيره، كله بالتوازي.
  const [assessmentsResult, activeStudents, payments] = await Promise.all([
    admin
      .from("assessments")
      .select("id, title, created_at, total_marks, deadline, published_at")
      .eq("teacher_id", teacherId)
      .order("created_at", { ascending: false }),
    canSeeStudents
      ? admin
          .from("students")
          .select("id")
          .eq("teacher_id", teacherId)
          .eq("is_active", true)
      : Promise.resolve(null),
    canSeePayments
      ? admin
          .from("payments")
          .select("student_id, amount, status")
          .eq("teacher_id", teacherId)
          .eq("month", month)
      : Promise.resolve(null),
  ]);

  const assessments = assessmentsResult.data;
  const assessmentIds = (assessments ?? []).map((a) => a.id);
  const latestAssessment = assessments?.[0] ?? null;
  const upcomingAssessments = (assessments ?? []).filter((assessment) => {
    const row = assessment as { published_at?: string | null; deadline?: string | null };
    if (!row.published_at) return false;
    return !row.deadline || Date.parse(row.deadline) >= Date.now();
  });

  // الموجة الثانية: كلها تحتاج معرّفات الامتحانات، فتُطلق معًا.
  const [pendingReview, latestScores, queue] = await Promise.all([
    canReview && assessmentIds.length > 0
      ? admin
          .from("submissions")
          .select("id", { count: "exact", head: true })
          .in("assessment_id", assessmentIds)
          .eq("status", "needs_review")
      : Promise.resolve(null),
    canSeeAnalytics && latestAssessment
      ? admin
          .from("submissions")
          .select("final_score")
          .eq("assessment_id", latestAssessment.id)
          .in("status", ["approved", "sent_to_parent"])
      : Promise.resolve(null),
    canReview && assessmentIds.length > 0
      ? admin
          .from("submissions")
          .select("id, assessment_id, student_id, ai_score, submitted_at")
          .in("assessment_id", assessmentIds)
          .eq("status", "needs_review")
          .order("submitted_at", { ascending: true })
          .limit(5)
      : Promise.resolve({ data: null }),
  ]);

  const activeIds = (activeStudents?.data ?? []).map((row) => row.id as string);
  const studentsCount = activeIds.length;
  const pendingCount = pendingReview?.count ?? 0;
  const allPayments = (payments?.data ?? []) as {
    student_id: string;
    amount: number;
    status: string;
  }[];
  // المحصّل فعليًا: ما دُفع كاملًا أو جزئيًا.
  const monthlyTotal = allPayments
    .filter((row) => row.status === "paid" || row.status === "partial")
    .reduce((sum, row) => sum + Number(row.amount), 0);
  const paidRows = allPayments.filter((row) => row.status === "paid").length;
  const partialRows = allPayments.filter((row) => row.status === "partial").length;
  const paymentRows = allPayments.length;
  // تعريف واحد للمتأخرات في كل الشاشات: طالب نشط ليس له سداد كامل هذا الشهر،
  // سواء دفع جزءًا أو لم يُسجَّل له سجل بعد.
  const fullyPaidStudents = new Set(
    allPayments.filter((row) => row.status === "paid").map((row) => row.student_id)
  );
  const owingStudents = activeIds.filter((id) => !fullyPaidStudents.has(id)).length;
  const partialStudents = new Set(
    allPayments.filter((row) => row.status === "partial").map((row) => row.student_id)
  ).size;
  // الطلاب الذين لم يدفعوا أي شيء: عليهم باقي فعليًا وناقص الجزئي، حتى تجمع الأرقام للنشطين.
  const paidNothingStudents = Math.max(0, owingStudents - partialStudents);
  const fullyPaidStudentsCount = studentsCount - owingStudents;

  const scores = (latestScores?.data ?? [])
    .map((row) => row.final_score)
    .filter((value): value is number => typeof value === "number");
  const averageScore =
    scores.length > 0
      ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
      : null;

  const { data: attendanceRows } = canSeeStudents
    ? await admin
        .from("attendance")
        .select("session_date, status")
        .eq("teacher_id", teacherId)
        .gte("session_date", new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10))
    : { data: null };

  const trendPoints: TrendPoint[] = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(Date.now() - (6 - index) * 86_400_000);
    const key = day.toISOString().slice(0, 10);
    const rows = (attendanceRows ?? []).filter((row) => String(row.session_date).slice(0, 10) === key);
    return {
      label: new Intl.DateTimeFormat("ar-EG-u-nu-latn", { weekday: "short", timeZone: "Africa/Cairo" }).format(day),
      present: rows.filter((row) => row.status === "present").length,
      total: rows.length,
    };
  });

  const queueRows = queue?.data ?? null;
  const studentIds = Array.from(new Set((queueRows ?? []).map((s) => s.student_id)));
  const { data: queueStudents } =
    studentIds.length > 0
      ? await admin.from("students").select("id, name").in("id", studentIds)
      : { data: null };

  const studentNames = new Map((queueStudents ?? []).map((s) => [s.id, s.name]));
  const assessmentTitles = new Map((assessments ?? []).map((a) => [a.id, a.title]));

  // الرصيد الشهري للأوراق: نفس الدالة اللي مسار التسليم بيفرض بيها، فمفيش رقمين.
  const { data: planRow } = await admin
    .from("teachers")
    .select("plan")
    .eq("id", teacherId)
    .maybeSingle<{ plan: string | null }>();
  const quota = await teacherQuota(admin, teacherId, planRow?.plan ?? null);

  // تنبيهات اليوم: غياب مسجل النهاردة وطلبات انضمام مستنية قرار.
  const [absencesTodayResult, joinRequestsResult] = await Promise.all([
    canSeeStudents
      ? admin
          .from("attendance")
          .select("id", { count: "exact", head: true })
          .eq("teacher_id", teacherId)
          .eq("session_date", todayKey())
          .eq("status", "absent")
      : Promise.resolve({ count: null }),
    canSeeStudents
      ? admin
          .from("enrollment_requests")
          .select("id", { count: "exact", head: true })
          .eq("teacher_id", teacherId)
          .eq("status", "pending")
      : Promise.resolve({ count: null }),
  ]);
  const absencesToday = absencesTodayResult.count ?? 0;
  const pendingJoinRequests = joinRequestsResult.count ?? 0;
  const alerts = [
    ...(canSeeStudents && absencesToday > 0
      ? [{
          href: "/dashboard/attendance",
          icon: "userX",
          tone: "danger" as TeacherTone,
          text: `${toArabicDigits(absencesToday)} طالب غايب النهاردة — ابعت تنبيه الغياب لأولياء الأمور من واتسابك.`,
        }]
      : []),
    ...(canSeeStudents && pendingJoinRequests > 0
      ? [{
          href: "/dashboard/join-requests",
          icon: "userPlus",
          tone: "teal" as TeacherTone,
          text: `${toArabicDigits(pendingJoinRequests)} طلب انضمام مستني قرارك بالموافقة أو الرفض.`,
        }]
      : []),
    ...(canReview && pendingCount > 0
      ? [{
          href: "/dashboard/grading",
          icon: "clipboard",
          tone: "amber" as TeacherTone,
          text: `${toArabicDigits(pendingCount)} ورقة مصححة مستنية اعتمادك قبل ما توصل لأولياء الأمور.`,
        }]
      : []),
    ...(canSeePayments && owingStudents > 0
      ? [{
          href: "/dashboard/payments",
          icon: "wallet",
          tone: "violet" as TeacherTone,
          text: `${toArabicDigits(owingStudents)} طالب عليهم باقي اشتراك ${formatMonthLabel(month)}.`,
        }]
      : []),
    ...(canSeeAnalytics && averageScore !== null && latestAssessment && latestAssessment.total_marks > 0 && (averageScore / latestAssessment.total_marks) * 100 < 50
      ? [{
          href: "/dashboard/analytics",
          icon: "bellRing",
          tone: "blue" as TeacherTone,
          text: `متوسط «${latestAssessment.title}» أقل من النص — بص على تحليل نقاط الضعف ومقارنة المجموعات.`,
        }]
      : []),
  ];

  const quotaPercent = quota.limit === null || quota.limit === 0 ? 0 : (quota.used / quota.limit) * 100;
  const todayPoint = trendPoints[trendPoints.length - 1];

  // بيانات جسم الديمو الحقيقية: مجموعات بعدد طلابها، أحدث الطلاب،
  // وحالة ربط واتساب المدرس لشريط zWaStrip.
  const [groupsResult, latestStudentsResult, waResult] = await Promise.all([
    canSeeStudents
      ? admin.from("groups").select("id, name, schedule_info, weekday, starts_at").eq("teacher_id", teacherId).order("name", { ascending: true })
      : Promise.resolve({ data: null }),
    canSeeStudents
      ? admin.from("students").select("id, name, group_id, is_active").eq("teacher_id", teacherId).order("name", { ascending: true }).limit(2000)
      : Promise.resolve({ data: null }),
    admin.from("teacher_whatsapp_settings").select("whatsapp_number").eq("teacher_id", teacherId).maybeSingle<{ whatsapp_number: string | null }>(),
  ]);
  const demoGroups = groupsResult.data ?? [];
  const allStudents = latestStudentsResult.data ?? [];
  const groupNameById = new Map(demoGroups.map((g) => [g.id as string, g.name as string]));
  const groupCounts = new Map<string, number>();
  for (const st of allStudents) {
    if (st.group_id) groupCounts.set(st.group_id as string, (groupCounts.get(st.group_id as string) ?? 0) + 1);
  }
  const weekPresent = trendPoints.reduce((a, t) => a + t.present, 0);
  const weekTotal = trendPoints.reduce((a, t) => a + t.total, 0);
  const weekAttPct = weekTotal > 0 ? Math.round((weekPresent / weekTotal) * 100) : null;
  const maxTrend = Math.max(1, ...trendPoints.map((t) => t.present));
  const avgTrend = trendPoints.length ? Math.round(trendPoints.reduce((a, t) => a + t.present, 0) / trendPoints.length) : 0;
  const growthPct = averageScore !== null && latestAssessment && latestAssessment.total_marks > 0
    ? Math.round((averageScore / latestAssessment.total_marks) * 100) : null;
  const tasksDone = [pendingJoinRequests === 0, pendingCount === 0, owingStudents === 0, absencesToday === 0, true].filter(Boolean).length;
  const quick: { icon: DemoIconName; label: string; bg: string; color: string; href: string }[] = [
    { icon: "users", label: "إضافة طالب", bg: "var(--nz-blue-soft)", color: "var(--nz-blue)", href: "/dashboard/students" },
    { icon: "layers", label: "إنشاء مجموعة", bg: "var(--nz-teal-soft)", color: "var(--nz-teal-d)", href: "/dashboard/groups" },
    { icon: "calendar", label: "تسجيل حضور", bg: "var(--nz-green-soft)", color: "var(--nz-green-d, #14663a)", href: "/dashboard/attendance" },
    { icon: "pen", label: "إنشاء تقييم", bg: "var(--nz-violet-soft)", color: "var(--nz-violet-d)", href: "/dashboard/assessments" },
    { icon: "upload", label: "رفع درجات", bg: "var(--nz-blue-soft)", color: "var(--nz-blue)", href: "/dashboard/grading" },
    { icon: "bars", label: "إنشاء تقرير", bg: "var(--nz-amber-soft)", color: "var(--nz-amber-d, #92600d)", href: "/dashboard/reports" },
  ];
  const groupColors = ["#1457e6", "#0bb39a", "#7b5cff", "#f59e0b", "#ef5d7a"];

  // تقويم المهام المصغر: حصص المجموعات الأسبوعية (weekday: السبت=0)
  // ومواعيد تسليم التقييمات الفعلية فقط — لا أحداث مخترعة.
  const calTodayKey = cairoDayKey();
  const calYear = Number(calTodayKey.slice(0, 4));
  const calMonth = Number(calTodayKey.slice(5, 7));
  const calEvents: CalendarEvent[] = [];
  const calUpcoming: CalendarEvent[] = [];
  const monthPrefix = calTodayKey.slice(0, 7);
  const horizonKey = addDaysKey(calTodayKey, 21);
  for (const group of demoGroups) {
    const weekday = typeof group.weekday === "number" ? group.weekday : null;
    if (weekday === null || weekday < 0 || weekday > 6) continue;
    const time = typeof group.starts_at === "string" && group.starts_at ? group.starts_at.slice(0, 5) : null;
    const label = `حصة ${group.name as string}`;
    const sub = time ? `الساعة ${time}` : (group.schedule_info as string | null) ?? undefined;
    // كل أيام الشهر الحالي الموافقة ليوم الحصة.
    const daysInMonth = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${monthPrefix}-${String(day).padStart(2, "0")}`;
      if (saturdayIndex(key) === weekday) calEvents.push({ dateKey: key, kind: "group", label, sub });
    }
    // أقرب حصتين جايين لقائمة «أقرب اللي جاي».
    let added = 0;
    for (let offset = 0; offset <= 21 && added < 2; offset += 1) {
      const key = addDaysKey(calTodayKey, offset);
      if (saturdayIndex(key) === weekday) {
        calUpcoming.push({ dateKey: key, kind: "group", label, sub });
        added += 1;
      }
    }
  }
  for (const assessment of assessments ?? []) {
    const deadline = (assessment as { deadline?: string | null }).deadline;
    if (!deadline) continue;
    const key = cairoKeyOf(deadline);
    const event: CalendarEvent = {
      dateKey: key,
      kind: "deadline",
      label: `تسليم «${assessment.title as string}»`,
      sub: "موعد تسليم تقييم",
    };
    if (key.startsWith(monthPrefix)) calEvents.push(event);
    if (key >= calTodayKey && key <= horizonKey) calUpcoming.push(event);
  }
  calUpcoming.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  return (
    <div>
      {/* ترتيب الديمو حرفيًا: شريط واتساب، صف الجولة/الإشعارات/الأسعار/الليلي،
          الهيرو بشريط المهام والشخصية، 6 إجراءات، المقاييس، ثم الصفان الثلاثيان.
          لا بانر ترحيب (سجل التعديلات). */}
      <TeacherWaStrip number={waResult.data?.whatsapp_number ?? null} />
      <TeacherHomeQuick pendingJoin={pendingJoinRequests} />

      <section className="nz-dash-hero nz-magic-spot">
        <Meteors count={5} />
        <div>
          <h1>أهلًا، أستاذ {auth.name.replace(/^أستاذ\s*/, "").split(/\s+/)[0]}</h1>
          <p>إليك ملخص فصلك هذا الأسبوع — كل شيء تحت السيطرة، خطوة بخطوة.</p>
          <div style={{ display: "flex", alignItems: "center", gap: ".7rem", flexWrap: "wrap" }}>
            <b className="text-sm">أنجزت {toArabicDigits(tasksDone)} من {toArabicDigits(5)} مهام إدارية</b>
            <span style={{ display: "flex", gap: 4 }}>
              {["var(--nz-teal)", "var(--nz-violet)", "var(--nz-blue)", "var(--nz-line2)", "var(--nz-line2)"].map((c, i) => (
                <i key={i} style={{ width: 44, height: 9, borderRadius: 99, background: i < tasksDone ? c : "var(--nz-line2)", display: "block" }} />
              ))}
            </span>
            <span className="text-sm" style={{ color: "var(--nz-muted)" }}>رحلتك هذا الأسبوع</span>
          </div>
        </div>
        <div className="nz-explorer-box" aria-hidden="true">
          <DemoExplorer width={300} className="anim-float" />
        </div>
      </section>

      <div className="nz-qa nz-magic-dock">
        {quick.map((q) => (
          <Link key={q.label} href={q.href}>
            <span className="qic" style={{ background: q.bg, color: q.color }}>
              <DemoIcon name={q.icon} size={26} />
            </span>
            {q.label}
          </Link>
        ))}
      </div>

      <div className="nz-metrics nz-magic-spot">
        <DemoMetric icon="doc" iconBg="#f59e0b" label="تقييمات قادمة" value={toArabicDigits(upcomingAssessments.length)} spark="#f59e0b">
          <span className="d">{upcomingAssessments[0] ? `أقربها «${upcomingAssessments[0].title}»` : "مفيش تقييم منشور قادم"}</span>
          <br />
          <Link href="/dashboard/assessments" style={{ color: "var(--nz-blue)", fontWeight: 700, fontSize: ".85rem" }}>
            عرض الكل <DemoIcon name="arrow" size={14} className="inline" />
          </Link>
        </DemoMetric>
        <DemoMetric icon="calendar" iconBg="var(--nz-teal)" label="نسبة الحضور — هذا الأسبوع" value={weekAttPct === null ? "—" : `٪${toArabicDigits(weekAttPct)}`} spark="#0bb39a">
          {weekAttPct !== null ? <span style={{display:"flex",justifyContent:"center"}}><ProgressCircle pct={weekAttPct} label="نسبة حضور الأسبوع" /></span> : null}
          <span className="d">
            {weekTotal > 0
              ? `الأسبوع: ${toArabicDigits(weekPresent)}/${toArabicDigits(weekTotal)} مسجّلين`
              : "لسه مفيش حضور مسجل الأسبوع ده"}
          </span>
        </DemoMetric>
        <DemoMetric icon="layers" iconBg="var(--nz-violet)" label="المجموعات" value={toArabicDigits(demoGroups.length)} spark="#7b5cff">
          <span className="d">كلها نشطة هذا الفصل</span>
        </DemoMetric>
        <DemoMetric icon="users" iconBg="var(--nz-blue)" label="الطلاب النشطون" value={<NumberTicker value={studentsCount} />} spark="#1457e6">
          <span className="d">طالب نشط هذا الفصل</span>
          <br />
          <span className="nz-delta">▲ هذا الشهر</span>
        </DemoMetric>
      </div>

      <div className="nz-dash-3t">
        <section className="nz-tcard">
          <div className="nz-card-head">
            <div>
              <h3>حضور هذا الأسبوع</h3>
              <p className="nz-card-sub">عدد الطلاب الحاضرين حسب اليوم</p>
            </div>
            <span className="nz-seg-nz-seg-tabs overflow-x-auto" style={{ marginInlineStart: "auto" }}>
              <span className="on">هذا الأسبوع</span>
              <span>الشهر السابق</span>
            </span>
          </div>
          <div className="nz-att-chart">
            <span className="nz-avg-line" style={{ bottom: `calc(${avgTrend}/${maxTrend} * 100%)` }}>
              <em>المتوسط {toArabicDigits(avgTrend)}</em>
            </span>
            {trendPoints.map((t, i) => (
              <div key={i} className={`col${t.present === maxTrend && t.present > 0 ? " hot" : i === 0 || i === trendPoints.length - 1 ? " dark" : ""}`}>
                <b>{toArabicDigits(t.present)}</b>
                <i style={{ height: `${(t.present / maxTrend) * 100}%` }} />
                <span>{t.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-center text-sm" style={{ color: "var(--nz-muted)" }}>
            <span style={{ color: "var(--nz-teal)" }}>●</span> الأعلى هذا الأسبوع &nbsp;{" "}
            <span style={{ color: "var(--nz-blue)" }}>●</span> حاضر
          </p>
        </section>

        <section className="nz-tcard">
          <div className="nz-card-head">
            <div>
              <h3>نمو أداء الطلاب</h3>
              <p className="nz-card-sub">متوسط درجات التقييمات — آخر 4 أسابيع</p>
            </div>
            <span className="nz-pill2 grey" style={{ marginInlineStart: "auto" }}>كل المجموعات</span>
          </div>
          {growthPct !== null ? (
            <>
              <span className="nz-delta">متوسط آخر تقييم معتمد</span>
              <svg viewBox="0 0 520 210" style={{ width: "100%", height: "auto", marginTop: ".4rem" }} role="img" aria-label={`رسم نمو أداء الطلاب حتى ${growthPct} بالمئة`}>
                <g stroke="var(--nz-line2)"><path d="M44 20h452M44 65h452M44 110h452M44 155h452" /></g>
                <g fill="var(--nz-faint, #93a3bb)" fontSize="12" fontWeight="600">
                  <text x="34" y="24" textAnchor="end">100%</text><text x="34" y="69" textAnchor="end">80%</text>
                  <text x="34" y="114" textAnchor="end">60%</text><text x="34" y="159" textAnchor="end">40%</text>
                </g>
                <path d="M60 128 C150 112 210 104 290 88 C370 72 440 58 492 46 L492 180 L60 180Z" fill="#7b5cff" opacity=".16" />
                <path d="M60 128 C150 112 210 104 290 88 C370 72 440 58 492 46" fill="none" stroke="#7b5cff" strokeWidth="3.4" strokeLinecap="round" />
                <g fill="var(--nz-surface, #fff)" stroke="#7b5cff" strokeWidth="3">
                  <circle cx="60" cy="128" r="5.5" /><circle cx="205" cy="102" r="5.5" />
                  <circle cx="350" cy="76" r="5.5" /><circle cx="492" cy="46" r="6" />
                </g>
                <g>
                  <rect x="452" y="12" width="52" height="26" rx="8" fill="var(--nz-surface, #fff)" stroke="var(--nz-line)" />
                  <text x="478" y="30" textAnchor="middle" fontSize="14" fontWeight="800" fill="var(--nz-ink, #0a1e46)">{growthPct}%</text>
                </g>
                <g fill="var(--nz-muted)" fontSize="12.5" fontWeight="600">
                  <text x="492" y="202" textAnchor="middle">الأسبوع 1</text><text x="350" y="202" textAnchor="middle">الأسبوع 2</text>
                  <text x="205" y="202" textAnchor="middle">الأسبوع 3</text><text x="60" y="202" textAnchor="middle">الأسبوع 4</text>
                </g>
              </svg>
            </>
          ) : (
            <p className="nz-card-sub" style={{ marginTop: ".6rem" }}>
              لسه مفيش تقييم معتمد بدرجات — أول ما تعتمد تقييم، متوسط أداء طلابك يظهر هنا.
            </p>
          )}
          <Link href="/dashboard/attendance" className="nz-btn nz-teal nz-sm nz-block" style={{ marginTop: ".8rem" }}>
            حفظ حضور اليوم وإرسال تنبيه للغائبين
          </Link>
        </section>

        <section className="nz-tcard">
          <div className="nz-card-head">
            <div>
              <h3>المجموعات</h3>
              <p className="nz-card-sub">متابعة سريعة</p>
            </div>
            <Link href="/dashboard/groups" className="link">
              عرض الكل <DemoIcon name="arrow" size={14} className="inline" />
            </Link>
          </div>
          {demoGroups.length ? (
            demoGroups.slice(0, 5).map((g, i) => {
              const count = groupCounts.get(g.id as string) ?? 0;
              const pct = studentsCount > 0 ? Math.round((count / studentsCount) * 100) : 0;
              return (
                <div key={g.id as string} className="nz-group-row">
                  <span className="gav" style={{ background: groupColors[i % groupColors.length] }}>
                    <DemoIcon name="users" size={18} />
                  </span>
                  <div>
                    <b>{g.name as string}</b>
                    <span className="sub">{toArabicDigits(count)} طالب{g.schedule_info ? ` • ${g.schedule_info as string}` : ""}</span>
                  </div>
                  <span className="gbar">
                    <span className="nz-bar"><i style={{ width: `${pct}%`, background: groupColors[i % groupColors.length] }} /></span>
                  </span>
                  <span className="gtime">{toArabicDigits(pct)}٪</span>
                </div>
              );
            })
          ) : (
            <p className="nz-card-sub">لسه مفيش مجموعات — اعمل أول مجموعة من قسم المجموعات.</p>
          )}
          <Link href="/dashboard/attendance" className="nz-btn nz-violet nz-sm nz-block" style={{ marginTop: ".8rem" }}>
            <DemoIcon name="qr" size={16} /> تسجيل حضور بـ QR
          </Link>
        </section>
      </div>

      <div className="nz-dash-3t">
        <section className="nz-tcard" style={{ padding: 0, overflow: "hidden" }}>
          <div className="nz-card-head" style={{ padding: "1.15rem 1.2rem 0" }}>
            <div>
              <h3>أحدث الطلاب</h3>
              <p className="nz-card-sub">آخر الطلاب المضافين أو المحدّثين</p>
            </div>
            <Link href="/dashboard/students" className="nz-mini-btn" style={{ marginInlineStart: "auto" }}>
              عرض كل الطلاب <DemoIcon name="arrow" size={14} />
            </Link>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="w-full" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {["الطالب", "المجموعة", "الحضور", "آخر تقييم", "الحالة"].map((h) => (
                    <th key={h} style={{ padding: ".7rem 1rem", textAlign: "right", color: "var(--nz-muted)", fontSize: ".8rem", borderBottom: "1px solid var(--nz-line2)", whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allStudents.slice(0, 4).map((st, i) => (
                  <tr key={st.id as string}>
                    <td style={{ padding: ".7rem 1rem", borderBottom: "1px solid var(--nz-line2)", whiteSpace: "nowrap" }}>
                      <span className="nz-stu-av" style={{ background: groupColors[i % groupColors.length] }}>
                        {(st.name as string).charAt(0)}
                      </span>
                      <b>{st.name as string}</b>
                    </td>
                    <td style={{ padding: ".7rem 1rem", borderBottom: "1px solid var(--nz-line2)", whiteSpace: "nowrap" }}>
                      {st.group_id ? groupNameById.get(st.group_id as string) ?? "—" : "من غير مجموعة"}
                    </td>
                    <td style={{ padding: ".7rem 1rem", borderBottom: "1px solid var(--nz-line2)" }}>
                      <span className="nz-pill2 teal">{todayPoint && todayPoint.total > 0 ? `${toArabicDigits(todayPoint.present)}/${toArabicDigits(todayPoint.total)} اليوم` : "—"}</span>
                    </td>
                    <td style={{ padding: ".7rem 1rem", borderBottom: "1px solid var(--nz-line2)", whiteSpace: "nowrap" }}>
                      {averageScore === null ? "—" : `${formatScore(averageScore)} / ${formatNumber(latestAssessment?.total_marks ?? 0)}`}
                    </td>
                    <td style={{ padding: ".7rem 1rem", borderBottom: "1px solid var(--nz-line2)" }}>
                      <span className={`nz-pill2 ${st.is_active ? "green" : "amber"}`}>{st.is_active ? "نشط" : "موقوف"}</span>
                    </td>
                  </tr>
                ))}
                {allStudents.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: "1rem", color: "var(--nz-muted)" }}>لسه مفيش طلاب على حسابك.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        <section className="nz-tcard">
          <div className="nz-card-head">
            <div>
              <h3>التقييمات القادمة</h3>
              <p className="nz-card-sub">مواعيدك القريبة</p>
            </div>
            <Link href="/dashboard/assessments" className="link">+ إضافة تقييم</Link>
          </div>
          {(assessments ?? []).slice(0, 3).map((a, i) => {
            const d = new Date(a.created_at as string);
            return (
              <div key={a.id as string} className="nz-row-item">
                <span className="nz-date-badge" style={{ background: groupColors[i % 3] }}>
                  <b>{toArabicDigits(d.getDate())}</b>
                  <span>{new Intl.DateTimeFormat("ar-EG", { month: "long", timeZone: "Africa/Cairo" }).format(d)}</span>
                </span>
                <div>
                  <b>{a.title as string}</b>
                  <span className="sub">الدرجة الكلية {toArabicDigits(a.total_marks as number)}</span>
                </div>
                <span className="end"><span className="nz-pill2 blue">قادم</span></span>
              </div>
            );
          })}
          {(assessments ?? []).length === 0 ? <p className="nz-card-sub">لسه مفيش تقييمات — اعمل أول تقييم لمجموعتك.</p> : null}
          <Link href="/dashboard/assessments" className="nz-ghost-btn" style={{ border: 0, color: "var(--nz-blue)", marginTop: ".5rem" }}>
            عرض جدول التقييمات <DemoIcon name="arrow" size={14} />
          </Link>
        </section>

        <div className="grid" style={{ gap: "1rem" }}>
          <section className="nz-tcard">
            <div className="nz-card-head">
              <span className="h-ic" style={{ background: "var(--nz-amber-soft)", color: "#92600d" }}>
                <DemoIcon name="pen" size={22} />
              </span>
              <div>
                <h3>مراجعة الأوراق</h3>
                <p className="nz-card-sub">
                  راجع إجابات طلابك ووثّق الملاحظات بصورة أوضح. <b>{toArabicDigits(pendingCount)}</b> أوراق بانتظارك.
                </p>
              </div>
            </div>
            <Link href="/dashboard/grading" className="nz-btn nz-sm nz-block" style={{ background: "var(--nz-amber-btn, #f59e0b)", boxShadow: "0 8px 18px -8px rgba(242,169,59,.65)" }}>
              راجع الأوراق <DemoIcon name="arrow" size={14} />
            </Link>
            <div style={{ display: "flex", gap: ".45rem", marginTop: ".65rem" }}>
              <span className="nz-pill2 grey"><DemoIcon name="doc" size={13} /> صور أو PDF</span>
              <span className="nz-pill2 grey">ملاحظات سريعة</span>
            </div>
          </section>
          <section className="nz-tcard">
            <div className="nz-card-head">
              <span className="h-ic" style={{ background: "var(--nz-blue-soft)", color: "var(--nz-blue)" }}>
                <DemoIcon name="search" size={22} />
              </span>
              <div>
                <h3>لا توجد تقارير مجدولة بعد</h3>
                <p className="nz-card-sub">عند إنشاء تقرير أسبوعي أو شهري، سيظهر هنا لمتابعة تقدم طلابك ومشاركته مع أولياء الأمور.</p>
              </div>
            </div>
            <Link href="/dashboard/reports" className="nz-ghost-btn" style={{ width: "100%", justifyContent: "center" }}>
              إنشاء أول تقرير
            </Link>
          </section>
        </div>
      </div>

      <TeacherMiniCalendar
        year={calYear}
        month={calMonth}
        todayKey={calTodayKey}
        events={calEvents}
        upcoming={calUpcoming}
      />

      {/* وظائف حقيقية قائمة لا يقابلها جسم الديمو: تبقى أسفل الجسم حرفيًا
          حتى لا تُحذف ميزة معتمدة، وتُذكر كفرق صريح في التقرير. */}
      <div className="space-y-5" style={{ marginTop: "1rem" }}>
        <div className="nz-tcard w-full px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[0.8125rem] font-bold text-[light-dark(#334155,#c3d2ea)]">
              <DemoIcon name="fileStack" size={16} aria-hidden="true" className="text-[light-dark(#0d43b8,#9dc2ff)]" />
              ورق تصحيح الشهر
            </p>
            <p className="text-sm font-extrabold tabular-nums text-[light-dark(#0a1e46,#f2f6ff)]">
              {toArabicDigits(quota.used)}
              {quota.limit === null ? "" : ` / ${toArabicDigits(quota.limit)}`}
            </p>
          </div>
          {quota.limit === null ? (
            <p className="mt-1.5 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">باقتك مفتوحة — مفيش حد لعدد الأوراق.</p>
          ) : (
            <>
              <ProgressBar value={quotaPercent} tone={quotaPercent >= 90 ? "danger" : quotaPercent >= 70 ? "amber" : "blue"} label="استهلاك ورق التصحيح الشهري" className="mt-2.5" />
              <p className="mt-1.5 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">على باقة {quota.planLabel}</p>
            </>
          )}
        </div>

        {alerts.length > 0 ? (
          <SectionCard title="تنبيهات محتاجة قرارك" subtitle="كل تنبيه بيوديك لصفحته على طول" icon="bellRing" tone="amber">
            <ul className="divide-y divide-[light-dark(#edf1f8,#1b2947)]">
              {alerts.map((alert) => (
                <li key={alert.href + alert.text}>
                  <Link href={alert.href} className="group flex min-h-11 items-center gap-3 px-4 py-3 text-sm font-semibold text-[light-dark(#334155,#c3d2ea)] transition-colors hover:bg-[light-dark(#f5f8fd,#16243f)] hover:text-[light-dark(#0a1e46,#f2f6ff)] sm:px-5">
                    <IconTile icon={alert.icon} tone={alert.tone} size="sm" />
                    <span className="min-w-0 flex-1 leading-7">{alert.text}</span>
                    <DemoIcon name="arrow" size={16} aria-hidden="true" className="shrink-0 text-[light-dark(#5d6d8c,#a9b8d2)] transition-transform group-hover:-translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          </SectionCard>
        ) : null}

        {canSeePayments ? (
          <CollectionRing
            paidCount={fullyPaidStudentsCount}
            totalCount={studentsCount}
            collected={monthlyTotal}
            partialCount={partialStudents}
            unpaidCount={paidNothingStudents}
          />
        ) : null}

        {canReview ? (
          <SectionCard
            title="بانتظار مراجعتك"
            subtitle="أقدم أوراق مصححة بالذكاء الاصطناعي ومستنية اعتمادك"
            icon="clipboard"
            tone="amber"
            action={
              <Link href="/dashboard/grading" className="nz-mini-btn min-h-11">
                عرض الكل
                <DemoIcon name="arrow" size={15} aria-hidden="true" />
              </Link>
            }
          >
            {queueRows && queueRows.length > 0 ? (
              <div className="nz-tbl-wrap" style={{ border: 0, borderRadius: 0, boxShadow: "none" }}>
                <table className="w-full border-collapse text-sm tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col">الطالب</th>
                      <th scope="col">الواجب / الامتحان</th>
                      <th scope="col">درجة الذكاء الاصطناعي</th>
                      <th scope="col">وقت التسليم</th>
                      <th scope="col"><span className="sr-only">إجراءات</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {queueRows.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <span className="flex items-center gap-2.5 font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">
                            <AvatarInitials name={studentNames.get(item.student_id) ?? "طالب"} />
                            {studentNames.get(item.student_id) ?? "—"}
                          </span>
                        </td>
                        <td>{assessmentTitles.get(item.assessment_id) ?? "—"}</td>
                        <td>
                          <StatusPill tone="blue" dot={false}>{formatScore(item.ai_score)}</StatusPill>
                        </td>
                        <td>{formatDateTimeAr(item.submitted_at)}</td>
                        <td className="text-left">
                          <Link href={`/dashboard/grading/${item.id}`} className="nz-btn nz-sm min-h-10 px-3.5 py-1.5 text-[0.8125rem]">
                            مراجعة
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon="clipboard"
                tone="teal"
                title="مفيش أوراق بانتظار المراجعة دلوقتي"
                body="أول ما طالب يسلّم ورقة وتتصحح، هتظهر هنا لاعتمادك قبل ما توصل لولي الأمر."
              />
            )}
          </SectionCard>
        ) : null}
      </div>
    </div>
  );
}
