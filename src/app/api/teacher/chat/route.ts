import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, hasPermission, requireApiAuth } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import { currentMonthKey, formatEGP, formatMonthLabel, todayKey } from "@/lib/utils";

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
});

interface TeacherFacts {
  teacherName: string;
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

  const [studentsResult, groupsResult, attendanceResult, assessmentsResult, paymentsResult, joinResult] =
    await Promise.all([
      canStudents
        ? admin.from("students").select("id, group_id").eq("teacher_id", teacherId).eq("is_active", true).limit(5000)
        : Promise.resolve({ data: null }),
      canStudents
        ? admin.from("groups").select("id, name").eq("teacher_id", teacherId).order("name")
        : Promise.resolve({ data: null }),
      canStudents
        ? admin.from("attendance").select("status").eq("teacher_id", teacherId).eq("session_date", today)
        : Promise.resolve({ data: null }),
      admin
        .from("assessments")
        .select("id, title, total_marks, created_at")
        .eq("teacher_id", teacherId)
        .order("created_at", { ascending: false })
        .limit(50),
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

  return {
    teacherName,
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
  };
}

function factsText(facts: TeacherFacts): string {
  const lines: string[] = [`المدرس: ${facts.teacherName}`];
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
  return lines.join("\n");
}

/** رد حتمي من الحقائق حسب نية السؤال — الأساس اللي ما بيخترعش. */
function deterministicReply(message: string, facts: TeacherFacts): string {
  const text = message.replace(/[؟?!.،]/g, " ");
  const has = (...words: string[]) => words.some((word) => text.includes(word));

  if (has("غياب", "غايب", "حضور", "حاضر")) {
    if (facts.absencesToday === null) return "بيانات الحضور مش متاحة لصلاحيتك. صفحة الحضور والغياب فيها التفاصيل.";
    return `النهاردة مسجل حضور ${facts.presentToday ?? 0} وغياب ${facts.absencesToday}. تقدر تبعت تنبيه الغياب لأولياء الأمور من صفحة الحضور والغياب، واحدًا تلو الآخر من واتسابك.`;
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
    if (!facts.latestAssessment) return "لسه مفيش واجبات أو امتحانات. اعمل أول واحد من صفحة الواجبات والامتحانات.";
    const latest = facts.latestAssessment;
    return latest.averagePercent === null
      ? `آخر واجب/امتحان «${latest.title}» ولسه مفيش أوراق معتمدة له، فمفيش متوسط لسه.`
      : `متوسط «${latest.title}» ${latest.averagePercent}% من ${latest.graded} ورقة معتمدة. تحليل نقاط الضعف ومقارنة المجموعات في صفحة التحليل.`;
  }
  if (has("طالب", "طلاب", "عدد")) {
    if (facts.activeStudents === null) return "بيانات الطلاب مش متاحة لصلاحيتك.";
    return `عندك ${facts.activeStudents} طالب نشط${facts.groups ? ` في ${facts.groups.length} مجموعة` : ""}.`;
  }
  return `أقدر أجاوبك من بياناتك الحقيقية عن الطلاب والمجموعات والحضور والغياب والتصحيح والمدفوعات وطلبات الانضمام ومتوسط آخر امتحان. اسألني عن أي واحدة من دول.\n${factsText(facts)}`;
}

async function modelReply(message: string, facts: TeacherFacts): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const { coachReply } = await import("@/lib/gemini");
    const prompt = [
      "إنت مساعد مدرس داخل منصة نظملي. جاوب بالعربية المصرية باختصار وود.",
      "استخدم الحقائق دي بس، وممنوع تخترع أي رقم أو اسم مش موجود فيها.",
      "لو السؤال بره الحقائق، قول إنك ما تعرفش ودلّه على الصفحة المناسبة في اللوحة.",
      "",
      "الحقائق:",
      factsText(facts),
      "",
      `سؤال المدرس: ${message}`,
    ].join("\n");
    const text = await Promise.race([
      coachReply({ prompt, feature: "teacher-chat" }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 12000)),
    ]);
    const cleaned = text.trim();
    return cleaned.length >= 2 && cleaned.length <= 2000 ? cleaned : null;
  } catch {
    return null; // النموذج وقع/اتأخر: الرد الحتمي من البيانات بيكفي.
  }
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

  try {
    const facts = await collectFacts(auth.teacherId, auth.name, auth.role);
    const reply =
      (await modelReply(parsed.data.message, facts)) ??
      deterministicReply(parsed.data.message, facts);
    return Response.json({ reply });
  } catch {
    return Response.json(
      { error: "المساعد مش قادر يوصل لبياناتك دلوقتي. جرّب تاني بعد شوية." },
      { status: 503 }
    );
  }
}
