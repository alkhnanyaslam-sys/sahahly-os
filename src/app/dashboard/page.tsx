import { countPhrase, STUDENTS } from "@/lib/arabic-count";
import Link from "next/link";
import { BellRing, ClipboardCheck, GraduationCap, UserPlus, UserX, Users, Wallet } from "lucide-react";
import KpiCard from "@/components/dashboard/KpiCard";
import CollectionRing from "@/components/dashboard/CollectionRing";
import AttendanceTrend, { type TrendPoint } from "@/components/dashboard/AttendanceTrend";
import QuickActions from "@/components/dashboard/QuickActions";
import { createAdminClient } from "@/lib/supabase/server";
import { teacherQuota } from "@/lib/teacher-usage";
import { hasPermission, requirePermission } from "@/lib/auth";
import {
  currentMonthKey,
  todayKey,
  formatDateTimeAr,
  formatEGP,
  formatMonthLabel,
  formatNumber,
  formatScore,
  toArabicDigits,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const auth = await requirePermission("dashboard.view");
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
      .select("id, title, created_at, total_marks")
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
          icon: UserX,
          text: `${toArabicDigits(absencesToday)} طالب غايب النهاردة — ابعت تنبيه الغياب لأولياء الأمور من واتسابك.`,
        }]
      : []),
    ...(canSeeStudents && pendingJoinRequests > 0
      ? [{
          href: "/dashboard/join-requests",
          icon: UserPlus,
          text: `${toArabicDigits(pendingJoinRequests)} طلب انضمام مستني قرارك بالموافقة أو الرفض.`,
        }]
      : []),
    ...(canReview && pendingCount > 0
      ? [{
          href: "/dashboard/grading",
          icon: ClipboardCheck,
          text: `${toArabicDigits(pendingCount)} ورقة مصححة مستنية اعتمادك قبل ما توصل لأولياء الأمور.`,
        }]
      : []),
    ...(canSeePayments && owingStudents > 0
      ? [{
          href: "/dashboard/payments",
          icon: Wallet,
          text: `${toArabicDigits(owingStudents)} طالب عليهم باقي اشتراك ${formatMonthLabel(month)}.`,
        }]
      : []),
    ...(canSeeAnalytics && averageScore !== null && latestAssessment && latestAssessment.total_marks > 0 && (averageScore / latestAssessment.total_marks) * 100 < 50
      ? [{
          href: "/dashboard/analytics",
          icon: BellRing,
          text: `متوسط «${latestAssessment.title}» أقل من النص — بص على تحليل نقاط الضعف ومقارنة المجموعات.`,
        }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-5">
        <div>
          <p className="eyebrow">
            {formatMonthLabel(month)}
          </p>
          <h1 className="title mt-1">أهلًا، {auth.name}</h1>
          <p className="mt-1.5 text-body text-ink-muted">نظرة سريعة على يومك.</p>
          <p className="mt-1 text-caption text-ink-soft">
            ورق الشهر ده: {toArabicDigits(quota.used)}
            {quota.limit === null ? " · باقتك مفتوحة" : ` من ${toArabicDigits(quota.limit)} على باقة ${quota.planLabel}`}
          </p>
        </div>
      </header>

      <section aria-label="مؤشرات الأداء" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {canSeeStudents ? (
          <KpiCard
            icon={Users}
            label="الطلاب النشطون"
            value={formatNumber(studentsCount)}
            caption="حساب شغّال على المنصة"
          />
        ) : null}
        {canReview ? (
          <KpiCard
            icon={ClipboardCheck}
            label="أوراق بانتظار المراجعة"
            value={toArabicDigits(pendingCount)}
            caption="مصححة بالذكاء الاصطناعي وتنتظر اعتمادك"
            state={pendingCount > 0 ? "wait" : "ok"}
            stateLabel={pendingCount > 0 ? "محتاجة منك قرار" : "مفيش متأخر"}
          />
        ) : null}
        {canSeeAnalytics ? (
          <KpiCard
            icon={GraduationCap}
            label="متوسط درجات آخر امتحان"
            value={
              averageScore === null
                ? formatScore(averageScore)
                : `${formatScore(averageScore)} من ${formatNumber(latestAssessment?.total_marks ?? 0)}`
            }
            caption={
              averageScore === null
                ? "لسه مفيش امتحان معتمد، فأول ما تعتمد امتحان يظهر متوسطه هنا."
                : `متوسط درجات الطلاب في «${latestAssessment?.title ?? "آخر امتحان"}» من ${formatNumber(latestAssessment?.total_marks ?? 0)}`
            }
          />
        ) : null}
        {canSeePayments ? (
          <KpiCard
            icon={Wallet}
            label="طلاب عليهم باقي"
            value={formatNumber(owingStudents)}
            caption={`من ${countPhrase(studentsCount, STUDENTS)} في ${formatMonthLabel(month)}`}
            state={owingStudents > 0 ? "wait" : "ok"}
            stateLabel={
              owingStudents > 0
                ? "لسه ما سدّدوش الشهر كله"
                : "الكل سدّد الشهر بالكامل"
            }
          />
        ) : null}
      </section>

      {alerts.length > 0 ? (
        <section aria-label="تنبيهات محتاجة قرارك" className="card">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-base font-bold text-ink">تنبيهات محتاجة قرارك</h2>
          </div>
          <ul className="divide-y divide-line">
            {alerts.map((alert) => {
              const Icon = alert.icon;
              return (
                <li key={alert.href + alert.text}>
                  <Link
                    href={alert.href}
                    className="flex min-h-11 items-center gap-3 px-5 py-3 text-sm text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink"
                  >
                    <Icon size={17} aria-hidden="true" className="shrink-0 text-warning-600" />
                    <span>{alert.text}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="grid items-start gap-4 lg:grid-cols-2">
        {canSeePayments ? (
          <CollectionRing
            paidCount={fullyPaidStudentsCount}
            totalCount={studentsCount}
            collected={monthlyTotal}
            partialCount={partialStudents}
            unpaidCount={paidNothingStudents}
          />
        ) : null}
        {canSeeStudents ? <AttendanceTrend points={trendPoints} /> : null}
      </section>

      {canReview ? (
        <section aria-label="أوراق بانتظار المراجعة" className="card">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-base font-bold text-ink">بانتظار مراجعتك</h2>
            <Link
              href="/dashboard/grading"
              className="link-quiet min-h-11"
            >
              عرض الكل
            </Link>
          </div>

          {queueRows && queueRows.length > 0 ? (
            <div className="table-wrap rounded-none border-0">
              <table className="table-clean tabular-nums">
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
                      <td className="font-semibold text-ink">
                        {studentNames.get(item.student_id) ?? "—"}
                      </td>
                      <td>{assessmentTitles.get(item.assessment_id) ?? "—"}</td>
                      <td>{formatScore(item.ai_score)}</td>
                      <td>{formatDateTimeAr(item.submitted_at)}</td>
                      <td className="text-left">
                        <Link
                          href={`/dashboard/grading/${item.id}`}
                          className="btn-primary px-3 py-1.5"
                        >
                          مراجعة
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state m-4 py-10">
              <p className="text-sm font-semibold">مفيش أوراق بانتظار المراجعة دلوقتي.</p>
            </div>
          )}
        </section>
      ) : null}

      <QuickActions />
    </div>
  );
}
