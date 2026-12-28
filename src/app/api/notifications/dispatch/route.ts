import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * مُرسِل التنبيهات المستحقة: بيتنده كل ٥ دقايق من pg_cron.
 *
 * - الطالب: تنبيه قبل حصته بساعة، وتنبيه قبلها 10 دقايق.
 * - المدرس: ملخص الصبح الساعة ٧ بتوقيت القاهرة، وتنبيه قبل كل مجموعة بساعة.
 *
 * كل تنبيه له `dedupe_key` فريد، فلو الحصة اتأجلت أو الوقت اتغيّر بيتحسب مفتاح
 * جديد، ولو الرسالة اتبعتت خلاص مش بتتبعت تاني.
 */
const MORNING_START_MINUTES = 7 * 60;
const MORNING_WINDOW_MINUTES = 20;

const CAIRO_WEEKDAY: Record<string, number> = { Sat: 0, Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6 };

/**
 * الوقت الحالي بتوقيت القاهرة عبر Intl، مش بإزاحة ثابتة:
 * مصر عندها توقيت صيفي، والإزاحة الثابتة بتزح المواعيد ساعة نص السنة.
 */
function cairoNow(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(get("hour")) % 24;
  return {
    weekday: CAIRO_WEEKDAY[get("weekday")] ?? 0, // السبت = 0
    minutes: hour * 60 + Number(get("minute")),
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
  };
}

function minutesOf(time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  return (hour ?? 0) * 60 + (minute ?? 0);
}

/**
 * السر بيُقرأ من متغير البيئة الأول، ولو مش موجود من `platform_settings.cron_secret`
 * (الجدول عليه RLS من غير أي policy عامة، والقراءة بالسيرفر بس).
 */
async function cronSecret(admin: ReturnType<typeof createAdminClient>): Promise<string> {
  const fromEnv = process.env.PUSH_CRON_SECRET ?? process.env.CRON_SECRET ?? "";
  if (fromEnv) return fromEnv;
  const { data } = await admin
    .from("platform_settings")
    .select("cron_secret")
    .limit(1)
    .maybeSingle<{ cron_secret: string | null }>();
  return data?.cron_secret ?? "";
}

async function authorised(request: Request, admin: ReturnType<typeof createAdminClient>): Promise<boolean> {
  const secret = await cronSecret(admin);
  if (!secret) return false;
  const header = request.headers.get("x-cron-secret") ?? "";
  const auth = request.headers.get("authorization") ?? "";
  const eq = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  return eq(header, secret) || eq(auth, `Bearer ${secret}`);
}

export async function POST(request: Request) {
  const admin = createAdminClient();
  if (!(await authorised(request, admin))) {
    return Response.json({ error: "غير مصرح." }, { status: 403 });
  }

  // eslint-disable-next-line
  const notifications = admin.from("notifications") as any;
  const now = new Date();
  const cairo = cairoNow(now);
  const queued: { key: string; title: string }[] = [];

  async function push(row: {
    key: string;
    teacherId: string;
    audienceUserId: string;
    title: string;
    body: string;
    kind: string;
    dueAt: Date;
  }) {
    const { error } = await notifications.insert({
      teacher_id: row.teacherId,
      title: row.title,
      body: row.body,
      audience: "direct",
      audience_user_id: row.audienceUserId,
      kind: row.kind,
      due_at: row.dueAt.toISOString(),
      dedupe_key: row.key,
      created_at: now.toISOString(),
    });
    if (!error) queued.push({ key: row.key, title: row.title });
    // خطأ 23505 = المفتاح موجود، يعني التنبيه اتبعت خلاص: مش مشكلة.
  }

  // 1) تنبيهات دروس الطالب
  // eslint-disable-next-line
  const lessons = admin.from("student_lessons") as any;
  const { data: todayLessons } = await lessons
    .select("id, student_id, teacher_id, subject, starts_at, place, weekday")
    .eq("weekday", cairo.weekday)
    .eq("is_active", true);

  const studentIds = Array.from(new Set(((todayLessons ?? []) as { student_id: string }[]).map((row) => row.student_id)));
  const { data: portalRows } = studentIds.length
    ? await admin.from("students").select("id, portal_user_id").in("id", studentIds)
    : { data: [] as { id: string; portal_user_id: string | null }[] };
  const portalByStudent = new Map(
    ((portalRows ?? []) as { id: string; portal_user_id: string | null }[]).map((row) => [row.id, row.portal_user_id])
  );

  for (const lesson of (todayLessons ?? []) as {
    id: string;
    student_id: string;
    teacher_id: string;
    subject: string;
    starts_at: string;
    place: string | null;
    weekday: number;
  }[]) {
    const portalUserId = portalByStudent.get(lesson.student_id);
    if (!portalUserId) continue;
    const startMinutes = minutesOf(lesson.starts_at);
    const delta = startMinutes - cairo.minutes;
    const where = lesson.place ? ` في ${lesson.place}` : "";
    const time = lesson.starts_at.slice(0, 5);

    if (delta >= 57 && delta <= 63) {
      await push({
        key: `lesson-soon:${lesson.id}:${cairo.dateKey}:60`,
        teacherId: lesson.teacher_id,
        audienceUserId: portalUserId,
        title: "فاضل ساعة على حصتك",
        body: `${lesson.subject} الساعة ${time}${where}.`,
        kind: "lesson_soon",
        dueAt: now,
      });
    }
    if (delta >= 7 && delta <= 13) {
      await push({
        key: `lesson-soon:${lesson.id}:${cairo.dateKey}:10`,
        teacherId: lesson.teacher_id,
        audienceUserId: portalUserId,
        title: "فاضل 10 دقايق على حصتك",
        body: `${lesson.subject} الساعة ${time}${where}.`,
        kind: "lesson_now",
        dueAt: now,
      });
    }
  }

  // 2) تنبيهات المجموعات للمدرس + ملخص الصبح
  // eslint-disable-next-line
  const groups = admin.from("groups") as any;
  const { data: scheduledGroups } = await groups
    .select("id, teacher_id, name, weekday, starts_at")
    .not("weekday", "is", null)
    .not("starts_at", "is", null);

  for (const group of (scheduledGroups ?? []) as {
    id: string;
    teacher_id: string;
    name: string;
    weekday: number;
    starts_at: string;
  }[]) {
    if (group.weekday !== cairo.weekday) continue;
    const delta = minutesOf(group.starts_at) - cairo.minutes;
    // نافذة ±3 دقايق: الكرون بيشتغل كل ٥ دقايق، فالمطابقة الدقيقة بتفلت أغلب المواعيد.
    if (delta < 57 || delta > 63) continue;

    const { count } = await admin
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("group_id", group.id)
      .eq("is_active", true);

    await push({
      key: `group-soon:${group.id}:${cairo.dateKey}`,
      teacherId: group.teacher_id,
      audienceUserId: group.teacher_id,
      title: `فاضل ساعة على مجموعة ${group.name}`,
      body: `${group.starts_at.slice(0, 5)} · ${count ?? 0} طالب نشط.`,
      kind: "group_soon",
      dueAt: now,
    });
  }

  if (
    cairo.minutes >= MORNING_START_MINUTES &&
    cairo.minutes < MORNING_START_MINUTES + MORNING_WINDOW_MINUTES
  ) {
    const today = ((scheduledGroups ?? []) as { id: string; teacher_id: string; name: string; weekday: number; starts_at: string }[])
      .filter((group) => group.weekday === cairo.weekday)
      .sort((a, b) => minutesOf(a.starts_at) - minutesOf(b.starts_at));

    const byTeacher = new Map<string, typeof today>();
    for (const group of today) {
      byTeacher.set(group.teacher_id, [...(byTeacher.get(group.teacher_id) ?? []), group]);
    }

    for (const [teacherId, teacherGroups] of byTeacher) {
      const lines: string[] = [];
      for (const group of teacherGroups) {
        const { count } = await admin
          .from("students")
          .select("id", { count: "exact", head: true })
          .eq("group_id", group.id)
          .eq("is_active", true);
        lines.push(`${group.name} — ${group.starts_at.slice(0, 5)} · ${count ?? 0} طالب`);
      }
      await push({
        key: `morning:${teacherId}:${cairo.dateKey}`,
        teacherId,
        audienceUserId: teacherId,
        title: "مجموعاتك النهاردة",
        body: lines.join(" | "),
        kind: "morning_digest",
        dueAt: now,
      });
    }
  }

  return Response.json({ ok: true, queued: queued.length, items: queued });
}
