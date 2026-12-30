import { createAdminClient } from "@/lib/supabase/server";
import { membershipsForStudent, type StudentMembership } from "@/lib/student-teachers";
import type { ChatAction } from "@/lib/chat-agent-core";

/**
 * سياق بوت «نظملي» الشخصي للطالب.
 * كل قراءة مقيدة بحساب الطالب أو عضوياته النشطة فقط؛ لا بيانات طالب آخر.
 */
export interface BotAssessment {
  id: string; title: string; type: string; teacherName: string; subject: string;
  groupName: string; studentCode: string; deadline: string | null;
  durationMinutes: number | null; questionCount: number; status: string;
}
export interface BotVideo {
  id: string; title: string; teacherName: string; subject: string; groupName: string;
  expiresAt: string | null; viewsLeft: number | null;
}
export interface BotContext {
  memberships: StudentMembership[];
  schedules: { teacherName: string; subject: string; groupName: string; schedule: string }[];
  assessments: BotAssessment[];
  videos: BotVideo[];
  results: { label: string; score: number; max: number; at: string | null }[];
  mistakesDue: number;
}
export interface BotOverview {
  teachers: number; today: number; pending: number; overdue: number; videos: number; mistakesDue: number;
}

const cairoDate = (value: Date | string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(typeof value === "string" ? new Date(value) : value);
const fmt = (value: string | null) => value
  ? new Intl.DateTimeFormat("ar-EG", { timeZone: "Africa/Cairo", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(value))
  : "من غير موعد نهائي";
const typeLabel = (type: string) => type === "mock_exam" ? "امتحان" : type === "homework" ? "واجب" : "كويز";

const contextCache = new Map<string, { ctx: BotContext; at: number }>();
const contextInFlight = new Map<string, Promise<BotContext>>();
const CONTEXT_TTL_MS = 10_000;

/**
 * صفحة الشات وطلب الرسالة بيبنوا نفس السياق ورا بعض؛ كاش 10 ثوانٍ
 * لكل طالب مع تجميع المتزامن بيقلل 9 استعلامات متكررة من غير ما
 * يخفي كويز جديد أكتر من ثوانٍ معدودة.
 */
export function studentBotContext(userId: string): Promise<BotContext> {
  const cached = contextCache.get(userId);
  if (cached && Date.now() - cached.at < CONTEXT_TTL_MS) {
    return Promise.resolve(cached.ctx);
  }
  let pending = contextInFlight.get(userId);
  if (!pending) {
    pending = buildStudentBotContext(userId)
      .then((ctx) => {
        contextCache.set(userId, { ctx, at: Date.now() });
        return ctx;
      })
      .finally(() => contextInFlight.delete(userId));
    contextInFlight.set(userId, pending);
  }
  return pending;
}

async function buildStudentBotContext(userId: string): Promise<BotContext> {
  const admin = createAdminClient() as any;
  const memberships = (await membershipsForStudent(userId).catch(() => [])).filter((m) => m.isActive);
  const grouped = memberships.filter((m) => m.groupId);
  const groupIds = [...new Set(grouped.map((m) => m.groupId as string))];
  const rosterIds = memberships.map((m) => m.rosterId);
  const byGroup = new Map(grouped.map((m) => [m.groupId, m]));

  const [groupsRes, assessmentsRes, videosRes, seatsRes, quizRes, mistakesRes] = await Promise.all([
    groupIds.length ? admin.from("groups").select("id, schedule_info, weekday, starts_at").in("id", groupIds).abortSignal(AbortSignal.timeout(3_500)) : Promise.resolve({ data: [] }),
    groupIds.length ? admin.from("assessments").select("id, title, type, group_id, teacher_id, deadline, duration_minutes, expected_question_count, published_at").in("group_id", groupIds).is("archived_at", null).not("published_at", "is", null).order("deadline", { ascending: true }).limit(100).abortSignal(AbortSignal.timeout(3_500)) : Promise.resolve({ data: [] }),
    groupIds.length ? admin.from("video_lectures").select("id, title, teacher_id, group_id, expires_at, published_at").in("group_id", groupIds).eq("status", "published").order("published_at", { ascending: false }).limit(50).abortSignal(AbortSignal.timeout(3_500)) : Promise.resolve({ data: [] }),
    rosterIds.length ? admin.from("video_seat_assignments").select("teacher_id, student_id").in("student_id", rosterIds).is("released_at", null).abortSignal(AbortSignal.timeout(3_500)) : Promise.resolve({ data: [] }),
    admin.from("quiz_sessions").select("subject, topic, score, num_questions, created_at").eq("user_id", userId).eq("status", "submitted").order("created_at", { ascending: false }).limit(10).abortSignal(AbortSignal.timeout(3_500)),
    admin.from("student_mistakes").select("id", { count: "exact", head: true }).eq("user_id", userId).lte("last_seen_at", new Date().toISOString()).abortSignal(AbortSignal.timeout(3_500)),
  ]);
  // كل قسم مستقل: عطل الفيديو أو المواعيد لا يعطّل الكويزات والمدرسين.
  for (const res of [groupsRes, assessmentsRes, videosRes, seatsRes, quizRes, mistakesRes]) {
    if (res?.error) console.error("[student-bot-context]", res.error.code ?? "query_failed");
  }

  const schedules = (groupsRes.data ?? []).flatMap((g: any) => {
    const m = byGroup.get(g.id); if (!m) return [];
    const days = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
    const schedule = g.schedule_info || [typeof g.weekday === "number" ? days[g.weekday] : g.weekday, typeof g.starts_at === "string" ? g.starts_at.slice(0, 5) : g.starts_at].filter(Boolean).join(" الساعة ");
    return schedule ? [{ teacherName: m.teacherName, subject: m.subject, groupName: m.groupName, schedule }] : [];
  });

  const rawAssessments = assessmentsRes.data ?? [];
  const assessmentIds = rawAssessments.map((a: any) => a.id);
  // المنشور مكتمل العدد المتوقع؛ لا نسحب كل صفوف الأسئلة لمجرد العد.
  // الاستعلام الاحتياطي للقديم فقط عندما العدد المتوقع غير مسجل.
  const legacyIds = rawAssessments.filter((a: any) => !a.expected_question_count).map((a: any) => a.id);
  const [questionsRes, attemptsRes] = assessmentIds.length ? await Promise.all([
    legacyIds.length
      ? admin.from("assessment_questions").select("assessment_id").in("assessment_id", legacyIds).limit(2000).abortSignal(AbortSignal.timeout(3_500))
      : Promise.resolve({ data: [], error: null }),
    admin.from("assessment_attempts").select("assessment_id, score, max_score, status, submitted_at, started_at").eq("student_id", userId).in("assessment_id", assessmentIds).abortSignal(AbortSignal.timeout(3_500)),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  if (questionsRes.error) console.error("[student-bot-context] assessment questions query failed", questionsRes.error.code ?? "query_failed");
  if (attemptsRes.error) console.error("[student-bot-context] assessment attempts query failed", attemptsRes.error.code ?? "query_failed");
  const counts = new Map<string, number>();
  for (const a of rawAssessments) if (a.expected_question_count) counts.set(a.id, Number(a.expected_question_count));
  for (const q of questionsRes.data ?? []) counts.set(q.assessment_id, (counts.get(q.assessment_id) ?? 0) + 1);
  const attempts = new Map((attemptsRes.data ?? []).map((a: any) => [a.assessment_id, a]));
  const assessments: BotAssessment[] = rawAssessments.flatMap((a: any) => {
    const m = byGroup.get(a.group_id); const count = counts.get(a.id) ?? 0;
    if (!m || m.teacherId !== a.teacher_id || count === 0) return [];
    return [{ id: a.id, title: a.title, type: a.type, teacherName: m.teacherName, subject: m.subject, groupName: m.groupName, studentCode: m.studentCode, deadline: a.deadline, durationMinutes: a.duration_minutes, questionCount: count, status: (attempts.get(a.id) as any)?.status ?? "pending" }];
  });

  const seatKeys = new Set((seatsRes.data ?? []).map((s: any) => `${s.teacher_id}:${s.student_id}`));
  const now = Date.now();
  const rawVideos = (videosRes.data ?? []).filter((v: any) => {
    const m = byGroup.get(v.group_id);
    return m && m.teacherId === v.teacher_id && seatKeys.has(`${v.teacher_id}:${m.rosterId}`) && (!v.expires_at || new Date(v.expires_at).getTime() > now);
  });
  const entRes = rawVideos.length && rosterIds.length
    ? await admin.from("video_view_entitlements").select("lecture_id, student_id, views_total, views_used").in("lecture_id", rawVideos.map((v: any) => v.id)).in("student_id", rosterIds).abortSignal(AbortSignal.timeout(3_500))
    : { data: [] };
  if (entRes.error) console.error("[student-bot-context] video entitlement query failed");
  const ent = new Map((entRes.data ?? []).map((e: any) => [`${e.lecture_id}:${e.student_id}`, e]));
  const videos: BotVideo[] = rawVideos.map((v: any) => {
    const m = byGroup.get(v.group_id)!; const e = ent.get(`${v.id}:${m.rosterId}`);
    return { id: v.id, title: v.title, teacherName: m.teacherName, subject: m.subject, groupName: m.groupName, expiresAt: v.expires_at, viewsLeft: e ? Math.max(0, Number((e as any).views_total) - Number((e as any).views_used)) : null };
  });

  const results = [
    ...(quizRes.data ?? []).filter((r: any) => typeof r.score === "number" && r.num_questions).map((r: any) => ({ label: `كويز ${r.subject ?? ""}${r.topic ? ` — ${r.topic}` : ""}`, score: Number(r.score), max: Number(r.num_questions), at: r.created_at })),
    ...(attemptsRes.data ?? []).filter((a: any) => a.status !== "in_progress" && a.max_score).map((a: any) => {
      const item = assessments.find((x) => x.id === a.assessment_id);
      return { label: item ? `${typeLabel(item.type)} ${item.title} — ${item.teacherName}` : "تقييم مدرس", score: Number(a.score ?? 0), max: Number(a.max_score), at: a.submitted_at ?? a.started_at };
    }),
  ].sort((a, b) => new Date(b.at ?? 0).getTime() - new Date(a.at ?? 0).getTime()).slice(0, 10);

  return { memberships, schedules, assessments, videos, results, mistakesDue: mistakesRes.count ?? 0 };
}

export function botOverview(ctx: BotContext): BotOverview {
  const today = cairoDate(new Date()); const now = Date.now();
  const pending = ctx.assessments.filter((a) => a.status === "pending" || a.status === "in_progress");
  return {
    teachers: new Set(ctx.memberships.map((m) => m.teacherId)).size,
    today: pending.filter((a) => a.deadline && cairoDate(a.deadline) === today).length,
    pending: pending.length,
    overdue: pending.filter((a) => a.deadline && new Date(a.deadline).getTime() < now).length,
    videos: ctx.videos.length, mistakesDue: ctx.mistakesDue,
  };
}

const assessmentLine = (a: BotAssessment) =>
  `• ${typeLabel(a.type)} «${a.title}» — ${a.teacherName} (${a.subject})، مجموعة ${a.groupName}، كودك ${a.studentCode}، ${a.questionCount} سؤال${a.durationMinutes ? ` في ${a.durationMinutes} دقيقة` : ""}، التسليم: ${fmt(a.deadline)}${a.status === "in_progress" ? " — بدأته ولسه ما سلّمتش" : ""}`;

export function personalBotReply(message: string, ctx: BotContext): { reply: string; actions: ChatAction[] } | null {
  const text = message.replace(/[؟?!.،]/g, " ");
  const has = (...words: string[]) => words.some((w) => text.includes(w));
  const today = cairoDate(new Date()); const now = Date.now();
  const pending = ctx.assessments.filter((a) => a.status === "pending" || a.status === "in_progress");
  const todayItems = pending.filter((a) => a.deadline && cairoDate(a.deadline) === today);
  const overdue = pending.filter((a) => a.deadline && new Date(a.deadline).getTime() < now);

  if (has("انهارده", "النهارده", "اليوم") && has("كويز", "واجب", "امتحان", "تقييم", "عندي", "ورايا", "مين")) {
    return { reply: todayItems.length ? `عندك انهارده ${todayItems.length}:\n${todayItems.map(assessmentLine).join("\n")}` : `مفيش كويز أو واجب أو امتحان موعده انهارده.${pending.length ? `\nاللي وراك عمومًا ${pending.length}، وأقربهم:\n${pending.slice(0, 3).map(assessmentLine).join("\n")}` : " ومفيش حاجة مستنياك من مدرسينك دلوقتي."}`, actions: [{ label: "افتح واجبات وكويزات مدرسيني", href: "/student/homework", kind: "open" }] };
  }
  if (has("ورايا", "اللي عليا", "عليا ايه", "عندي ايه", "مهامي", "مطلوب مني", "كويزاتي", "واجباتي", "امتحاناتي", "تقييماتي")) {
    const parts = [pending.length ? `اللي وراك ${pending.length}${overdue.length ? `، منهم ${overdue.length} عدى موعده` : ""}:\n${pending.slice(0, 10).map(assessmentLine).join("\n")}` : "مفيش واجبات أو كويزات أو امتحانات مستنياك من مدرسينك دلوقتي."];
    if (ctx.mistakesDue) parts.push(`وعندك ${ctx.mistakesDue} غلطة مستحقة للمراجعة.`);
    if (ctx.videos.length) parts.push(`وعندك ${ctx.videos.length} محاضرة فيديو متاحة في قسم الفيديو.`);
    return { reply: parts.join("\n\n"), actions: [{ label: "افتح اللي وراك", href: "/student/homework", kind: "open" }, ...(ctx.mistakesDue ? [{ label: "راجع أخطائي", href: "/student/mistakes", kind: "open" as const }] : [])] };
  }
  if (has("مدرسيني", "مدرسي", "مجموعاتي", "اكوادي", "أكوادي", "كودي عند")) {
    return { reply: ctx.memberships.length ? `مدرسينك ومجموعاتك:\n${ctx.memberships.map((m) => `• ${m.teacherName} — ${m.subject}، مجموعة ${m.groupName}، كودك ${m.studentCode}`).join("\n")}` : "حسابك مش مربوط بمدرس أو مجموعة لسه. افتح لينك مجموعة مدرسك وسجّل، وبعد موافقته هعرف مدرسك ومادتك ومجموعتك وكودك.", actions: [{ label: "واجبات وكويزات مدرسيني", href: "/student/homework", kind: "open" }] };
  }
  if (has("مواعيدي", "مواعيد", "حصصي", "جدولي", "امتى الحصة", "إمتى الحصة")) {
    const lines = [...ctx.schedules.map((s) => `• ${s.teacherName} (${s.subject}) — ${s.groupName}: ${s.schedule}`), ...pending.filter((a) => a.deadline).slice(0, 5).map((a) => `• تسليم ${typeLabel(a.type)} «${a.title}» عند ${a.teacherName}: ${fmt(a.deadline)}`)];
    const videoLine = ctx.videos.length ? `محاضرات الفيديو المتاحة ليك ${ctx.videos.length}: ${ctx.videos.slice(0, 5).map((v) => `«${v.title}» عند ${v.teacherName}`).join("، ")}.` : "مفيش محاضرات فيديو منشورة ومتاحة لمجموعاتك دلوقتي.";
    return { reply: `${lines.length ? `مواعيدك اللي أعرفها:\n${lines.join("\n")}` : "مفيش مواعيد حصص أو تسليمات مسجلة عندك دلوقتي."}\n\n${videoLine}`, actions: [{ label: "افتح واجباتي", href: "/student/homework", kind: "open" }, { label: "محاضرات مدرسيني", href: "/student/video", kind: "open" }] };
  }
  if (has("فيديوهاتي", "محاضراتي", "الفيديو", "محاضرة فيديو", "مشاهداتي")) {
    return { reply: ctx.videos.length ? `محاضرات الفيديو المتاحة ليك:\n${ctx.videos.slice(0, 10).map((v) => `• «${v.title}» — ${v.teacherName} (${v.subject})، ${v.groupName}${v.viewsLeft === null ? "" : `، باقي لك ${v.viewsLeft} مرة مشاهدة`}، متاحة لحد ${fmt(v.expiresAt)}`).join("\n")}` : "مفيش محاضرات فيديو منشورة ومتاحة لمجموعاتك دلوقتي.", actions: [{ label: "افتح محاضرات مدرسيني", href: "/student/video", kind: "open" }] };
  }
  if (has("نتائجي", "نتيجتي", "درجاتي", "آخر نتيجة")) {
    return { reply: ctx.results.length ? `آخر نتائجك:\n${ctx.results.slice(0, 7).map((r) => `• ${r.label}: ${r.score}/${r.max} (${Math.round((r.score / r.max) * 100)}٪)`).join("\n")}` : "لسه مفيش نتائج مسلّمة عندك.", actions: [{ label: "سجل النتائج", href: "/student/results", kind: "open" }] };
  }
  if (has("تقدر تعمل ايه", "تقدر تساعدني", "انت مين", "إنت مين", "اسمك ايه", "قدراتك")) {
    const o = botOverview(ctx);
    return { reply: `أنا «نظملي»، مساعدك الشخصي ومتوصل بحسابك ومدرسينك ومجموعاتك. أقدر أقولك كويزات انهارده واللي وراك ومواعيدك وفيديوهاتك ونتائجك وأخطاءك، وأشرح لك أي درس، وألخصه، وأعملك أسئلة تدريب وخطة مذاكرة — كل ده من مكان واحد.\nحالتك دلوقتي: ${o.pending} حاجة مستنياك، ${o.today} موعدها انهارده، ${o.videos} فيديو متاح، و${o.mistakesDue} غلطة للمراجعة.`, actions: [{ label: "إيه اللي ورايا؟", href: "/student/homework", kind: "open" }] };
  }
  return null;
}
