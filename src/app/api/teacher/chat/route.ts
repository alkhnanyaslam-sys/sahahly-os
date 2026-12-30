import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, hasPermission, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import { currentMonthKey, formatEGP, formatMonthLabel, todayKey } from "@/lib/utils";
import { ensureTeacherCode, teacherGrowthStats } from "@/lib/growth-server";
import { allowRequest } from "@/lib/rate-limit";
import { consumePlanQuota } from "@/lib/plan-usage";
import { teacherPlanFor } from "@/lib/teacher-plan";
import { TEACHER_PLAN_LABELS } from "@/lib/plan-limits";
import {
  buildAgentPrompt,
  detectIntent,
  extractNumber,
  extractQuoted,
  isConfirmation,
  numbersGrounded,
  practicalFallback,
  sanitizeHistory,
  type ChatAction,
  type ChatTurn,
} from "@/lib/chat-agent-core";
import { normalizeArabic } from "@/lib/student-chat-core";
import { whatsappUrl } from "@/lib/whatsapp-link";
import {
  guardTeacherSubjectRequest,
  guardTeacherSubjectText,
} from "@/lib/teacher-subject-lock-server";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * مساعد المدرس داخل لوحته: يجيب من بياناته الحقيقية بس (طلاب/مجموعات/
 * حضور/مدفوعات/تصحيح)، وكل رقم في الرد جاي من استعلام خادمي مقيّد
 * بـ teacher_id الخاص بصاحب الجلسة. مفيش اختراع: اللي مش في البيانات
 * بيقول إنه مش عارفه ويدلّه على الصفحة الصح.
 *
 * Gemini اختياري وخادمي فقط: لو GEMINI_API_KEY موجود بيصيغ الرد من
 * الحقائق المحسوبة هنا بس، ولو وقع أو اتأخر الرد الحتمي بيكفي.
 * مفيش أي مفتاح في العميل.
 */

const bodySchema = z.object({
  message: z.string().trim().min(1, "اكتب سؤالك الأول.").max(500),
  history: z.unknown().optional(),
});

interface TeacherFacts {
  teacherName: string;
  /** مادة المدرس المسجلة — نطاق الشات كله، ومفيش توليد براها. */
  teacherSubject: string;
  activeStudents: number | null;
  groups: { name: string; students: number }[] | null;
  absencesToday: number | null;
  presentToday: number | null;
  pendingGrading: number | null;
  monthLabel: string;
  collectedThisMonth: number | null;
  owingStudents: number | null;
  pendingJoinRequests: number | null;
  latestAssessment: { title: string; averagePercent: number | null; graded: number } | null;
  promo: { code: string; attributed: number; paid: number; commissionDeferred: number; commissionDue: number; commissionPaid: number } | null;
  plan: { name: string; status: string | null; trialEndsAt: string | null } | null;
  topAbsentees: { name: string; absences: number }[] | null;
  upcomingAssessments: { title: string; deadline: string }[] | null;
  groupAverages: { name: string; averagePercent: number; graded: number }[] | null;
  electronic: { pendingApproval: number; approved: number; averagePercent: number | null } | null;
}

async function collectFacts(
  teacherId: string,
  teacherName: string,
  role: Parameters<typeof hasPermission>[0]
): Promise<TeacherFacts> {
  const admin = createAdminClient();
  const month = currentMonthKey();
  const today = todayKey();
  const canStudents = hasPermission(role, "students.manage");
  const canPayments = hasPermission(role, "payments.manage");
  const canGrading = hasPermission(role, "grading.review");
  const canBilling = hasPermission(role, "billing.manage");
  // التقييمات ودرجاتها: assessments.manage أو analytics.view أو grading.review
  // (receptionist مالوش أي واحدة، فلا عناوين ولا متوسطات ولا مواعيد).
  const canAssessments =
    hasPermission(role, "assessments.manage") ||
    hasPermission(role, "analytics.view") ||
    hasPermission(role, "grading.review");
  const canAnalytics = hasPermission(role, "analytics.view");
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

  const [studentsResult, groupsResult, attendanceResult, assessmentsResult, paymentsResult, joinResult, absencesResult, teacherResult, promoResult] =
    await Promise.all([
      canStudents
        ? admin.from("students").select("id, name, group_id").eq("teacher_id", teacherId).eq("is_active", true).limit(5000)
        : Promise.resolve({ data: null }),
      canStudents
        ? admin.from("groups").select("id, name").eq("teacher_id", teacherId).order("name")
        : Promise.resolve({ data: null }),
      canStudents
        ? admin.from("attendance").select("status").eq("teacher_id", teacherId).eq("session_date", today)
        : Promise.resolve({ data: null }),
      canAssessments
        ? admin
            .from("assessments")
            .select("id, title, total_marks, created_at, deadline, group_id")
            .eq("teacher_id", teacherId)
            .order("created_at", { ascending: false })
            .limit(50)
        : Promise.resolve({ data: null }),
      canPayments
        ? admin.from("payments").select("student_id, amount, status").eq("teacher_id", teacherId).eq("month", month)
        : Promise.resolve({ data: null }),
      canStudents
        ? admin
            .from("enrollment_requests")
            .select("id", { count: "exact", head: true })
            .eq("teacher_id", teacherId)
            .eq("status", "pending")
        : Promise.resolve({ count: null }),
      canStudents
        ? admin
            .from("attendance")
            .select("student_id")
            .eq("teacher_id", teacherId)
            .eq("status", "absent")
            .gte("session_date", thirtyDaysAgo)
            .limit(5000)
        : Promise.resolve({ data: null }),
      // المادة بتتقرا دايمًا (نطاق الشات)، والخطة ما بتتعرضش في
      // الحقائق إلا بصلاحية الفوترة زي ما كانت.
      // eslint-disable-next-line
      (admin.from("teachers") as any)
        .select("subject, plan, subscription_status, trial_ends_at")
        .eq("id", teacherId)
        .maybeSingle(),
      canBilling
        ? Promise.all([ensureTeacherCode(teacherId), teacherGrowthStats(teacherId)])
        : Promise.resolve(null),
    ]);

  const students = studentsResult.data ?? null;
  const groups =
    groupsResult.data && students
      ? groupsResult.data.map((group) => ({
          name: group.name as string,
          students: students.filter((row) => row.group_id === group.id).length,
        }))
      : null;

  const attendance = attendanceResult.data ?? null;
  const assessments = assessmentsResult.data ?? [];
  const assessmentIds = assessments.map((row) => row.id);

  let pendingGrading: number | null = null;
  let latestAssessment: TeacherFacts["latestAssessment"] = null;
  if (assessmentIds.length > 0) {
    const [pendingResult, latestScoresResult] = await Promise.all([
      canGrading
        ? admin
            .from("submissions")
            .select("id", { count: "exact", head: true })
            .in("assessment_id", assessmentIds)
            .eq("status", "needs_review")
        : Promise.resolve({ count: null }),
      admin
        .from("submissions")
        .select("final_score")
        .eq("assessment_id", assessments[0]!.id)
        .in("status", ["approved", "sent_to_parent"]),
    ]);
    pendingGrading = pendingResult.count ?? null;
    const scores = (latestScoresResult.data ?? [])
      .map((row) => row.final_score)
      .filter((value): value is number => typeof value === "number");
    const total = Number(assessments[0]!.total_marks) || 0;
    latestAssessment = {
      title: assessments[0]!.title as string,
      averagePercent:
        scores.length > 0 && total > 0
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length / total) * 100)
          : null,
      graded: scores.length,
    };
  } else {
    pendingGrading = canGrading ? 0 : null;
  }

  let electronic: TeacherFacts["electronic"] = canAssessments ? { pendingApproval: 0, approved: 0, averagePercent: null } : null;
  if (canAssessments && assessmentIds.length > 0) {
    const { data: attemptRows } = await (admin as any).from("assessment_attempts")
      .select("score, max_score, status").in("assessment_id", assessmentIds)
      .in("status", ["submitted", "approved"]).limit(10000);
    const rows = (attemptRows ?? []) as any[];
    const approvedRows = rows.filter((r) => r.status === "approved" && Number(r.max_score) > 0);
    electronic = {
      pendingApproval: rows.filter((r) => r.status === "submitted").length,
      approved: approvedRows.length,
      averagePercent: approvedRows.length
        ? Math.round(approvedRows.reduce((sum, r) => sum + (Number(r.score) / Number(r.max_score)) * 100, 0) / approvedRows.length)
        : null,
    };
    // آخر تقييم: لو له نتائج إلكترونية معتمدة فهي الأساس، مش الأوراق بس.
    if (assessments[0]) {
      const { data: latestAttempts } = await (admin as any).from("assessment_attempts")
        .select("score, max_score").eq("assessment_id", assessments[0].id).eq("status", "approved").limit(5000);
      const latestRows = ((latestAttempts ?? []) as any[]).filter((r) => Number(r.max_score) > 0);
      if (latestRows.length && latestAssessment) {
        latestAssessment = {
          ...latestAssessment,
          averagePercent: Math.round(latestRows.reduce((sum, r) => sum + (Number(r.score) / Number(r.max_score)) * 100, 0) / latestRows.length),
          graded: latestRows.length,
        };
      }
    }
  }

  let collectedThisMonth: number | null = null;
  let owingStudents: number | null = null;
  if (paymentsResult.data && students) {
    collectedThisMonth = paymentsResult.data
      .filter((row) => row.status === "paid" || row.status === "partial")
      .reduce((sum, row) => sum + Number(row.amount), 0);
    const fullyPaid = new Set(
      paymentsResult.data.filter((row) => row.status === "paid").map((row) => row.student_id)
    );
    owingStudents = students.filter((row) => !fullyPaid.has(row.id)).length;
  }

  // غياب متكرر آخر 30 يوم: عدّ لكل طالب من سجلات المدرس نفسه.
  let topAbsentees: TeacherFacts["topAbsentees"] = null;
  if (absencesResult.data && students) {
    const nameById = new Map(students.map((row) => [row.id as string, row.name as string]));
    const counts = new Map<string, number>();
    for (const row of absencesResult.data as { student_id: string }[]) {
      counts.set(row.student_id, (counts.get(row.student_id) ?? 0) + 1);
    }
    topAbsentees = [...counts.entries()]
      .filter(([id]) => nameById.has(id))
      .map(([id, absences]) => ({ name: nameById.get(id)!, absences }))
      .sort((a, b) => b.absences - a.absences)
      .slice(0, 5);
  }

  const upcomingAssessments = !canAssessments ? null : assessments
    .filter((row) => row.deadline && String(row.deadline).slice(0, 10) >= today)
    .map((row) => ({ title: row.title as string, deadline: String(row.deadline).slice(0, 10) }))
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .slice(0, 5);

  // متوسط كل مجموعة من النتائج المعتمدة لتقييمات المدرس (آخر 50 تقييمًا).
  let groupAverages: TeacherFacts["groupAverages"] = null;
  if (canAnalytics && groupsResult.data && assessmentIds.length > 0) {
    const { data: gradedRows } = await admin
      .from("submissions")
      .select("assessment_id, final_score")
      .in("assessment_id", assessmentIds)
      .in("status", ["approved", "sent_to_parent"])
      .limit(5000);
    const assessmentById = new Map(assessments.map((row) => [row.id as string, row]));
    const byGroup = new Map<string, { sum: number; graded: number }>();
    for (const row of (gradedRows ?? []) as { assessment_id: string; final_score: number | null }[]) {
      const assessment = assessmentById.get(row.assessment_id);
      const total = Number(assessment?.total_marks) || 0;
      if (!assessment?.group_id || total <= 0 || typeof row.final_score !== "number") continue;
      const entry = byGroup.get(assessment.group_id as string) ?? { sum: 0, graded: 0 };
      entry.sum += (row.final_score / total) * 100;
      entry.graded += 1;
      byGroup.set(assessment.group_id as string, entry);
    }
    const { data: approvedAttempts } = await (admin as any).from("assessment_attempts")
      .select("assessment_id, score, max_score").in("assessment_id", assessmentIds).eq("status", "approved").limit(10000);
    for (const row of (approvedAttempts ?? []) as any[]) {
      const assessment = assessmentById.get(row.assessment_id);
      if (!assessment?.group_id || !Number(row.max_score)) continue;
      const entry = byGroup.get(assessment.group_id as string) ?? { sum: 0, graded: 0 };
      entry.sum += (Number(row.score) / Number(row.max_score)) * 100;
      entry.graded += 1;
      byGroup.set(assessment.group_id as string, entry);
    }
    groupAverages = groupsResult.data
      .filter((group) => byGroup.has(group.id as string))
      .map((group) => {
        const entry = byGroup.get(group.id as string)!;
        return {
          name: group.name as string,
          averagePercent: Math.round(entry.sum / entry.graded),
          graded: entry.graded,
        };
      })
      .sort((a, b) => b.averagePercent - a.averagePercent);
  } else if (canAnalytics && groupsResult.data) {
    groupAverages = [];
  }

  const promoCode = promoResult?.[0] ?? null;
  const growth = promoResult?.[1] ?? null;
  const promo: TeacherFacts["promo"] =
    promoCode && growth
      ? {
          code: promoCode.code,
          attributed: growth.attributed,
          paid: growth.paid,
          commissionDeferred: growth.commissionPending,
          commissionDue: growth.commissionPayable + growth.commissionApproved,
          commissionPaid: growth.commissionPaid,
        }
      : null;

  const teacherRow = teacherResult.data as {
    subject: string | null;
    plan: string | null;
    subscription_status: string | null;
    trial_ends_at: string | null;
  } | null;
  const plan: TeacherFacts["plan"] = canBilling && teacherRow
    ? {
        name: teacherRow.plan ?? "starter",
        status: teacherRow.subscription_status,
        trialEndsAt: teacherRow.trial_ends_at ? String(teacherRow.trial_ends_at).slice(0, 10) : null,
      }
    : null;

  return {
    teacherName,
    teacherSubject: (teacherRow?.subject ?? "").trim(),
    activeStudents: students ? students.length : null,
    groups,
    absencesToday: attendance ? attendance.filter((row) => row.status === "absent").length : null,
    presentToday: attendance ? attendance.filter((row) => row.status !== "absent").length : null,
    pendingGrading,
    monthLabel: formatMonthLabel(month),
    collectedThisMonth,
    owingStudents,
    pendingJoinRequests: joinResult.count ?? null,
    latestAssessment,
    promo,
    plan,
    topAbsentees,
    upcomingAssessments,
    groupAverages,
    electronic,
  };
}

function factsText(facts: TeacherFacts): string {
  const lines: string[] = [`المدرس: ${facts.teacherName}`];
  if (facts.teacherSubject) {
    lines.push(`مادة المدرس المسجلة: ${facts.teacherSubject} — كل الشغل والتحليل والإنشاء على المادة دي بس، وممنوع توليد أو شرح مادة تانية.`);
  }
  if (facts.activeStudents !== null) lines.push(`الطلاب النشطون: ${facts.activeStudents}`);
  if (facts.groups) {
    lines.push(
      facts.groups.length
        ? `المجموعات: ${facts.groups.map((g) => `${g.name} (${g.students} طالب)`).join("، ")}`
        : "المجموعات: لسه مفيش مجموعات"
    );
  }
  if (facts.absencesToday !== null) {
    lines.push(`حضور النهاردة: حاضر ${facts.presentToday ?? 0}، غايب ${facts.absencesToday}`);
  }
  if (facts.pendingGrading !== null) lines.push(`أوراق بانتظار المراجعة: ${facts.pendingGrading}`);
  if (facts.collectedThisMonth !== null) {
    lines.push(
      `مدفوعات ${facts.monthLabel}: المحصّل ${formatEGP(facts.collectedThisMonth)}، وطلاب عليهم باقي: ${facts.owingStudents ?? 0}`
    );
  }
  if (facts.pendingJoinRequests !== null) {
    lines.push(`طلبات انضمام بانتظار القرار: ${facts.pendingJoinRequests}`);
  }
  if (facts.latestAssessment) {
    const latest = facts.latestAssessment;
    lines.push(
      latest.averagePercent === null
        ? `آخر واجب/امتحان: «${latest.title}» ولسه مفيش أوراق معتمدة له`
        : `آخر واجب/امتحان: «${latest.title}» متوسطه ${latest.averagePercent}% من ${latest.graded} ورقة معتمدة`
    );
  }
  if (facts.topAbsentees) {
    lines.push(
      facts.topAbsentees.length
        ? `أكتر غياب آخر 30 يوم: ${facts.topAbsentees.map((s) => `${s.name} (${s.absences} مرة)`).join("، ")}`
        : "أكتر غياب آخر 30 يوم: مفيش غياب مسجل"
    );
  }
  if (facts.upcomingAssessments) {
    lines.push(
      facts.upcomingAssessments.length
        ? `تقييمات جاية بمواعيد تسليم: ${facts.upcomingAssessments.map((a) => `«${a.title}» آخره ${a.deadline}`).join("، ")}`
        : "تقييمات جاية بمواعيد تسليم: مفيش"
    );
  }
  if (facts.groupAverages) {
    lines.push(
      facts.groupAverages.length
        ? `متوسط المجموعات من الأوراق المعتمدة: ${facts.groupAverages.map((g) => `${g.name} ${g.averagePercent}% (${g.graded} ورقة)`).join("، ")}`
        : "متوسط المجموعات: لسه مفيش أوراق معتمدة كفاية"
    );
  }
  if (facts.electronic) {
    lines.push(`نتائج إلكترونية: ${facts.electronic.pendingApproval} مستنية اعتماد المدرس، و${facts.electronic.approved} معتمدة دخلت التقارير${facts.electronic.averagePercent === null ? "" : ` بمتوسط ${facts.electronic.averagePercent}%`}. الاختياري بيتصحح تلقائيًا، والمقالي بدرجة المدرس، وبعد الاعتماد الدرجة تظهر للطالب في درجاته عند مدرسه.`);
  }
  if (facts.promo) {
    lines.push(
      `كود البرومو الخاص بالمدرس: ${facts.promo.code} (طالبك يدفع 99 ذكية أو 449 ترم أو 199 معسكر أول دفعة، وعمولتك ثابتة 20 أو 60 أو 40 جنيهًا مؤجلة حتى إكمال أول شهر أو انتهاء استرداد الترم). طلاب جُم بالكود: ${facts.promo.attributed}، دفعوا: ${facts.promo.paid}. عمولات مؤجلة: ${formatEGP(facts.promo.commissionDeferred)}، مستحقة قابلة للصرف: ${formatEGP(facts.promo.commissionDue)}، واتدفع قبل كده: ${formatEGP(facts.promo.commissionPaid)}`
    );
  }
  if (facts.plan) {
    lines.push(
      `خطة المدرس على نظملي: ${facts.plan.name}${facts.plan.status ? `، حالة الاشتراك: ${facts.plan.status}` : ""}${facts.plan.trialEndsAt ? `، نهاية التجربة: ${facts.plan.trialEndsAt}` : ""}`
    );
  }
  return lines.join("\n");
}

/** رد حتمي من الحقائق حسب نية السؤال — الأساس اللي ما بيخترعش. */
function deterministicReply(message: string, facts: TeacherFacts): string {
  const text = message.replace(/[؟?!.،]/g, " ");
  const has = (...words: string[]) => words.some((word) => text.includes(word));

  if (has("برومو", "عمول", "كودي", "إحالة", "احالة")) {
    if (!facts.promo) return "بيانات البرومو والعمولات مش متاحة لصلاحيتك. كودك وعمولاتك في إعداداتك الشخصية قسم «البرومو والعمولات».";
    return `كود البرومو بتاعك: ${facts.promo.code} — طالبك يدفع 99 ذكية أو 449 ترم أو 199 معسكر على أول دفعة بس، وإنت عمولة ثابتة 20 أو 60 أو 40 جنيهًا حسب الباقة، مؤجلة حتى إكمال أول شهر أو انتهاء استرداد الترم. جالك بالكود ${facts.promo.attributed} طالب، دفع منهم ${facts.promo.paid}. عمولاتك المؤجلة ${formatEGP(facts.promo.commissionDeferred)}، والمستحقة القابلة للصرف ${formatEGP(facts.promo.commissionDue)}، واللي اتدفع قبل كده ${formatEGP(facts.promo.commissionPaid)}. التفاصيل في إعداداتك الشخصية قسم «البرومو والعمولات».`;
  }
  if (has("خطتي", "اشتراكي", "باقتي")) {
    if (!facts.plan) return "بيانات خطتك مش متاحة لصلاحيتك. تفاصيل الاشتراك في صفحة «الاشتراك والنمو».";
    return `خطتك الحالية على نظملي: ${facts.plan.name}${facts.plan.status ? ` وحالة اشتراكك: ${facts.plan.status}` : ""}${facts.plan.trialEndsAt ? ` وتجربتك بتخلص ${facts.plan.trialEndsAt}` : ""}. التفاصيل والتجديد في صفحة «الاشتراك والنمو».`;
  }
  if (has("غاب كتير", "بيغيب", "غياب متكرر", "أكتر غياب")) {
    if (!facts.topAbsentees) return "بيانات الحضور مش متاحة لصلاحيتك.";
    return facts.topAbsentees.length
      ? `أكتر طلاب غيابًا آخر 30 يوم: ${facts.topAbsentees.map((s) => `${s.name} (${s.absences} مرة)`).join("، ")}.`
      : "مفيش غياب مسجل عندك آخر 30 يوم.";
  }
  if (has("جاية", "جايه", "القادمة", "مواعيد التسليم")) {
    if (!facts.upcomingAssessments) return "بيانات التقييمات مش متاحة لصلاحيتك.";
    return facts.upcomingAssessments.length
      ? `التقييمات الجاية: ${facts.upcomingAssessments.map((a) => `«${a.title}» آخر تسليم ${a.deadline}`).join("، ")}.`
      : "مفيش تقييمات جاية بمواعيد تسليم مسجلة.";
  }
  if (has("أقوى مجموعة", "اقوى مجموعة", "متوسط المجموعات", "مقارنة المجموعات")) {
    if (!facts.groupAverages) return "بيانات المجموعات مش متاحة لصلاحيتك.";
    return facts.groupAverages.length
      ? `متوسط كل مجموعة من النتائج المعتمدة: ${facts.groupAverages.map((g) => `${g.name} ${g.averagePercent}% (${g.graded} ورقة)`).join("، ")}. الأقوى دلوقتي «${facts.groupAverages[0]!.name}».`
      : "لسه مفيش نتائج معتمدة كفاية عشان أقارن المجموعات.";
  }
  if (has("غياب", "غايب", "حضور", "حاضر")) {
    if (facts.absencesToday === null) return "بيانات الحضور مش متاحة لصلاحيتك. صفحة الحضور والغياب فيها التفاصيل.";
    return `النهاردة مسجل حضور ${facts.presentToday ?? 0} وغياب ${facts.absencesToday}. تقدر تبعت تنبيه الغياب لأولياء الأمور من صفحة الحضور والغياب، واحدًا تلو الآخر من واتسابك.`;
  }
  if (has("اعتماد", "نتائج إلكترونية", "نتائج الكويز", "درجات الطلاب", "مستني اعتماد")) {
    if (!facts.electronic) return "بيانات النتائج مش متاحة لصلاحيتك.";
    return `عندك ${facts.electronic.pendingApproval} نتيجة إلكترونية مستنية اعتمادك، و${facts.electronic.approved} معتمدة دخلت التقارير${facts.electronic.averagePercent === null ? "" : ` بمتوسط ${facts.electronic.averagePercent}%`}. الاختياري اتصحح تلقائيًا؛ افتح «التقييمات والنتائج» ثم «النتائج والاعتماد» واعتمد، فتظهر الدرجة للطالب وتنضاف للتقرير.`;
  }
  if (has("تصحيح", "مراجعة", "أوراق", "ورق")) {
    if (facts.pendingGrading === null) return "بيانات التصحيح مش متاحة لصلاحيتك. صفحة مراجعة التصحيح فيها القائمة.";
    return facts.pendingGrading > 0
      ? `عندك ${facts.pendingGrading} ورقة مصححة ومستنية اعتمادك في صفحة مراجعة التصحيح.`
      : "مفيش أوراق بانتظار المراجعة دلوقتي، كله معتمد.";
  }
  if (has("دفع", "مدفوعات", "فلوس", "اشتراك", "محصل", "باقي", "متأخر")) {
    if (facts.collectedThisMonth === null) return "بيانات المدفوعات مش متاحة لصلاحيتك. صفحة المدفوعات فيها التفاصيل.";
    return `في ${facts.monthLabel} حصّلت ${formatEGP(facts.collectedThisMonth)}، ولسه ${facts.owingStudents ?? 0} طالب عليهم باقي. التفاصيل والإيصالات في صفحة المدفوعات.`;
  }
  if (has("مجموع", "مجموعات")) {
    if (!facts.groups) return "بيانات المجموعات مش متاحة لصلاحيتك.";
    return facts.groups.length
      ? `عندك ${facts.groups.length} مجموعة: ${facts.groups.map((g) => `${g.name} (${g.students} طالب نشط)`).join("، ")}.`
      : "لسه مفيش مجموعات. اعمل أول مجموعة من صفحة الطلاب والمجموعات.";
  }
  if (has("طلب", "انضمام", "تقديم")) {
    if (facts.pendingJoinRequests === null) return "طلبات الانضمام مش متاحة لصلاحيتك.";
    return facts.pendingJoinRequests > 0
      ? `عندك ${facts.pendingJoinRequests} طلب انضمام مستني قرارك في صفحة طلبات التقديم.`
      : "مفيش طلبات انضمام مستنية قرارك دلوقتي.";
  }
  if (has("امتحان", "واجب", "متوسط", "درجات", "نتيجة")) {
    if (!facts.latestAssessment) return "بيانات الواجبات والامتحانات ومتوسطاتها مش متاحة لصلاحيتك، أو لسه مفيش واجبات مسجلة.";
    const latest = facts.latestAssessment;
    return latest.averagePercent === null
      ? `آخر واجب/امتحان «${latest.title}» ولسه مفيش أوراق معتمدة له، فمفيش متوسط لسه.`
      : `متوسط «${latest.title}» ${latest.averagePercent}% من ${latest.graded} ورقة معتمدة. تحليل نقاط الضعف ومقارنة المجموعات في صفحة التحليل.`;
  }
  if (has("طالب", "طلاب", "عدد")) {
    if (facts.activeStudents === null) return "بيانات الطلاب مش متاحة لصلاحيتك.";
    return `عندك ${facts.activeStudents} طالب نشط${facts.groups ? ` في ${facts.groups.length} مجموعة` : ""}.`;
  }
  return `أقدر أجاوبك من بياناتك الحقيقية عن الطلاب والمجموعات والحضور والغياب والتصحيح والمدفوعات وطلبات الانضمام ومتوسط آخر امتحان وكود البرومو والعمولات وخطتك والتقييمات الجاية. اسألني عن أي واحدة من دول.\n${factsText(facts)}`;
}

async function modelReply(
  message: string,
  facts: TeacherFacts,
  history: ChatTurn[]
): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const { coachReply } = await import("@/lib/gemini");
    const prompt = buildAgentPrompt({
      roleLabel: "مساعد مدرس",
      facts: factsText(facts),
      history,
      message,
      capabilities:
        `إنشاء مجموعة، إنشاء واجب/كويز إلكتروني بعد تأكيد، بحث طالب بالاسم، تجهيز تقرير واتساب لولي أمر يفتح من رقم المدرس نفسه، وتحليل الحضور والمدفوعات والمجموعات من بياناته${facts.teacherSubject ? ` — وكل ده في مادته المسجلة (${facts.teacherSubject}) بس، وممنوع توليد أو شرح أي مادة تانية` : ""}`,
    });
    const text = await Promise.race([
      coachReply({ prompt, feature: "teacher-chat" }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 12000)),
    ]);
    const cleaned = text.trim();
    if (cleaned.length < 2 || cleaned.length > 2000) return null;
    // أي رقم في رد النموذج لازم يكون موجودًا في الحقائق المحسوبة،
    // وإلا الرد الحتمي هو اللي يطلع — مفيش رقم مخترع يعدي.
    const normalizeDigits = (value: string) =>
      value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    if (!numbersGrounded(cleaned, factsText(facts))) return null;
    return cleaned;
  } catch {
    return null; // النموذج وقع/اتأخر: الرد الحتمي من البيانات بيكفي.
  }
}


interface ActionResult { reply: string; actions: ChatAction[] }

/**
 * تنفيذ فعلي آمن من الشات: إنشاء مجموعة/واجب، بحث طالب، تقرير واتساب
 * جاهز. كل عملية مقيدة بـ teacher_id وصلاحية الدور، والواجب (بيوصل
 * إشعار للطلاب) محتاج تأكيد صريح في دور تالي. مفيش إرسال تلقائي:
 * تقرير الواتساب رابط يفتح واتساب المدرس وهو يضغط إرسال.
 */
async function executeAction(
  auth: Awaited<ReturnType<typeof requireApiAuth>>,
  message: string,
  history: ChatTurn[]
): Promise<ActionResult | null> {
  const admin = createAdminClient();
  const intent = detectIntent(message);
  const lastAssistant = [...history].reverse().find((t) => t.role === "assistant")?.text ?? "";

  // تأكيد واجب مقترح في الدور اللي فات.
  if (isConfirmation(message) && lastAssistant.includes("أكد الإنشاء")) {
    const title = extractQuoted(lastAssistant);
    if (!title) return null;
    if (!hasPermission(auth.role, "assessments.manage") || auth.readOnly) {
      return { reply: practicalFallback({ reason: "إنشاء الواجب مش متاح لصلاحيتك أو حسابك للقراءة بس دلوقتي.", alternative: "افتح صفحة الواجبات والتقييمات وأنشئه من هناك، أو جدد اشتراكك من صفحة الاشتراك." }), actions: [{ label: "الواجبات والتقييمات", href: "/dashboard/assessments", kind: "open" }] };
    }
    const marks = extractNumber(lastAssistant) ?? 10;
    const { data, error } = await admin
      .from("assessments")
      .insert({ teacher_id: auth.teacherId, group_id: null, title, type: "quiz", total_marks: marks, mark_scheme_url: null, deadline: null, answer_mode: "mcq_essay" })
      .select("id, title")
      .single();
    if (error || !data) {
      return { reply: practicalFallback({ reason: "مقدرتش أنشئ الواجب دلوقتي بسبب عطل مؤقت.", alternative: "جرّب تاني بعد شوية أو أنشئه من صفحة الواجبات والتقييمات." }), actions: [{ label: "الواجبات والتقييمات", href: "/dashboard/assessments", kind: "open" }] };
    }
    console.info(`[teacher-chat] action=create_assessment teacher=${auth.teacherId} id=${data.id}`);
    return {
      reply: `اتعمل الكويز الإلكتروني «${title}» من ${marks} درجة. افتحه عشان تضيف الأسئلة وتنشره لطلابك.`,
      actions: [{ label: "افتح الواجبات والتقييمات", href: "/dashboard/assessments", kind: "done" }],
    };
  }

  if (intent === "create_group") {
    if (!hasPermission(auth.role, "students.manage") || auth.readOnly) {
      return { reply: practicalFallback({ reason: "إنشاء المجموعات مش متاح لصلاحيتك أو حسابك للقراءة بس دلوقتي.", alternative: "افتح صفحة الطلاب والمجموعات، أو جدد اشتراكك لو التجربة خلصت." }), actions: [{ label: "الطلاب والمجموعات", href: "/dashboard/students", kind: "open" }] };
    }
    const name = extractQuoted(message) ?? message.match(/مجموعة\s+([^\n،,.؟?]{2,50})/)?.[1]?.trim() ?? null;
    if (!name) {
      return { reply: practicalFallback({ reason: "تمام، أعمل لك مجموعة جديدة على طول.", alternative: "اكتب اسمها بين علامتين زي: اعمل مجموعة «تالتة علمي أ».", question: "اسم المجموعة إيه؟" }), actions: [] };
    }
    const { data, error } = await admin
      .from("groups")
      .insert({ teacher_id: auth.teacherId, name, grade_level: "", schedule_info: null, weekday: null, starts_at: null })
      .select("id, name")
      .single();
    if (error || !data) {
      return { reply: practicalFallback({ reason: "مقدرتش أعمل المجموعة دلوقتي بسبب عطل مؤقت.", alternative: "جرّب تاني بعد شوية أو اعملها من صفحة الطلاب والمجموعات." }), actions: [{ label: "الطلاب والمجموعات", href: "/dashboard/students", kind: "open" }] };
    }
    console.info(`[teacher-chat] action=create_group teacher=${auth.teacherId} id=${data.id}`);
    return {
      reply: `اتعملت مجموعة «${name}». ضيف طلابها من صفحة الطلاب والمجموعات، أو ابعت لهم رابط الانضمام.`,
      actions: [{ label: "افتح الطلاب والمجموعات", href: "/dashboard/students", kind: "done" }],
    };
  }

  if (intent === "create_assessment") {
    const title = extractQuoted(message);
    if (!title) {
      return { reply: practicalFallback({ reason: "تمام، أجهز لك كويز إلكتروني (اختياري ومقالي) على طول.", alternative: "اكتب عنوانه بين علامتين ودرجته، زي: اعمل كويز «مراجعة الباب الأول» من 20.", question: "عنوان الكويز إيه ودرجته كام؟" }), actions: [] };
    }
    const marks = extractNumber(message) ?? 10;
    return {
      reply: `هعمل كويز إلكتروني «${title}» من ${marks} درجة، وهيظهر لطلابك بعد ما تضيف أسئلته وتنشره. أكد الإنشاء؟ اكتب «أيوه».`,
      actions: [],
    };
  }

  if (intent === "search_students") {
    if (!hasPermission(auth.role, "students.manage")) {
      return { reply: practicalFallback({ reason: "بيانات الطلاب مش متاحة لصلاحيتك.", alternative: "اطلب من صاحب الحساب يفعّل لك صلاحية إدارة الطلاب." }), actions: [] };
    }
    const fragment = extractQuoted(message) ?? message.match(/(?:عن|طالب|طالبة)\s+([^\n،,.؟?]{2,40})/)?.[1]?.trim() ?? null;
    if (!fragment) {
      return { reply: practicalFallback({ reason: "أدور لك على طول في طلابك.", alternative: "اكتب اسم الطالب أو جزء منه، زي: دور على طالب «أحمد».", question: "اسم الطالب إيه؟" }), actions: [] };
    }
    const { data } = await admin
      .from("students")
      .select("name, group_id, is_active")
      .eq("teacher_id", auth.teacherId)
      .ilike("name", `%${fragment.replace(/[%_]/g, " ")}%`)
      .limit(10);
    const rows = data ?? [];
    return {
      reply: rows.length
        ? `لقيت ${rows.length} نتيجة عندك:\n${rows.map((r) => `• ${r.name}${r.is_active ? "" : " (غير نشط)"}`).join("\n")}\nالتفاصيل في صفحة الطلاب والمجموعات.`
        : practicalFallback({ reason: `مفيش طالب عندك اسمه فيه «${fragment}».`, alternative: "جرّب جزء أقصر من الاسم، أو شوف قائمة طلابك كلها في صفحة الطلاب والمجموعات." }),
      actions: [{ label: "الطلاب والمجموعات", href: "/dashboard/students", kind: "open" }],
    };
  }

  if (intent === "whatsapp_report") {
    if (!hasPermission(auth.role, "students.manage")) {
      return { reply: practicalFallback({ reason: "بيانات الطلاب وأولياء الأمور مش متاحة لصلاحيتك.", alternative: "صفحة التقارير فيها تجهيز رسائل أولياء الأمور لصاحب الصلاحية." }), actions: [{ label: "التقارير", href: "/dashboard/reports", kind: "open" }] };
    }
    const [{ data: students }, { data: wa }] = await Promise.all([
      admin.from("students").select("name, parent_phone").eq("teacher_id", auth.teacherId).eq("is_active", true).limit(500),
      // eslint-disable-next-line
      (admin.from("teacher_whatsapp_settings") as any).select("whatsapp_number").eq("teacher_id", auth.teacherId).maybeSingle(),
    ]);
    const normMessage = normalizeArabic(message);
    const student = (students ?? []).find((row) => {
      const first = normalizeArabic(String(row.name ?? "")).split(" ")[0];
      return first.length >= 3 && normMessage.includes(first);
    });
    if (!student) {
      return { reply: practicalFallback({ reason: "أجهز لك تقرير ولي الأمر على طول.", alternative: "اكتب اسم الطالب في طلبك، أو افتح صفحة التقارير واختاره من القائمة.", question: "التقرير لأنهي طالب؟" }), actions: [{ label: "التقارير", href: "/dashboard/reports", kind: "open" }] };
    }
    if (!wa?.whatsapp_number) {
      return { reply: practicalFallback({ reason: `لقيت ${student.name}، بس رقم واتسابك مش مربوط لسه فمش هقدر أفتح المحادثة من رقمك.`, alternative: "اربط رقمك من إعداداتك قسم واتساب المدرس، وبعدها أجهز لك الرابط فورًا." }), actions: [{ label: "إعدادات واتساب المدرس", href: "/dashboard/settings", kind: "open" }] };
    }
    const link = student.parent_phone
      ? whatsappUrl(String(student.parent_phone), `السلام عليكم، مع حضرتك أستاذ ${auth.name}. تقرير متابعة ${student.name} من منصة نظملي: هبعت لحضرتك آخر نتيجة وحضور الطالب، وأي استفسار أنا موجود.`)
      : null;
    if (!link) {
      return { reply: practicalFallback({ reason: `رقم ولي أمر ${student.name} مش مسجل أو مش صالح عندك.`, alternative: "حدّث رقم ولي الأمر في بيانات الطالب، أو جهز التقرير من صفحة التقارير." }), actions: [{ label: "التقارير", href: "/dashboard/reports", kind: "open" }] };
    }
    return {
      reply: `جهزت رسالة تقرير ${student.name} لولي أمره. دوس الزر هيفتح واتسابك على المحادثة بالنص جاهز، وراجعه واضغط إرسال بنفسك.`,
      actions: [{ label: "افتح واتساب ولي الأمر", href: link, kind: "open" }],
    };
  }

  return null;
}

export async function POST(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("dashboard.view");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  // قفل المادة قبل الحصة والنموذج: طلب صريح بمادة/لغة تانية، أو رسالة
  // بتذكر مادة تانية (شرح/إنشاء/بحث)، بيترفض 403 ومفيش توليد بيحصل
  // ولا حصة بتتخصم. عنوان واجب مقترح في دور فات وبيتأكد دلوقتي
  // بيتحرس برضه، عشان السجل ما يبقاش باب خلفي لمادة تانية.
  const history = sanitizeHistory(parsed.data.history);
  const subjectGuard =
    (await guardTeacherSubjectRequest(auth.teacherId, body as Record<string, unknown>)) ??
    (await guardTeacherSubjectText(auth.teacherId, parsed.data.message, "طلب في الشات"));
  if (subjectGuard) return subjectGuard;
  if (isConfirmation(parsed.data.message)) {
    const lastAssistant = [...history].reverse().find((t) => t.role === "assistant")?.text ?? "";
    const proposedTitle = lastAssistant.includes("أكد الإنشاء") ? extractQuoted(lastAssistant) : null;
    const titleGuard = await guardTeacherSubjectText(auth.teacherId, proposedTitle, "إنشاء كويز");
    if (titleGuard) return titleGuard;
  }

  // كل رسالة = جمع حقائق من القاعدة + نداء Gemini. حدود الباقة من
  // plan-limits (يومي وشهري)، وفوقها 12/دقيقة ضد الإغراق.
  if (!(await allowRequest("teacher-chat-minute", auth.userId, 60, 12))) {
    return Response.json({ error: "رسائل كتير في وقت قصير. استنى دقيقة وجرّب تاني." }, { status: 429 });
  }
  const plan = await teacherPlanFor(auth.teacherId);
  const quota = await consumePlanQuota({
    service: "teacher-chat",
    subjectId: auth.teacherId,
    perDay: plan.limits.chatPerDay,
    perMonth: plan.limits.chatPerMonth,
    label: "شات المدرس",
    planLabel: TEACHER_PLAN_LABELS[plan.plan],
  });
  if (!quota.allowed) {
    return Response.json({ error: quota.error }, { status: 429 });
  }

  try {
    const action = await executeAction(auth, parsed.data.message, history);
    if (action) return Response.json(action);
    const facts = await collectFacts(auth.teacherId, auth.name, auth.role);
    const reply =
      (await modelReply(parsed.data.message, facts, history)) ??
      deterministicReply(parsed.data.message, facts);
    return Response.json({ reply, actions: [] });
  } catch {
    await quota.refund();
    return Response.json(
      { error: "المساعد مش قادر يوصل لبياناتك دلوقتي. جرّب تاني بعد شوية." },
      { status: 503 }
    );
  }
}
