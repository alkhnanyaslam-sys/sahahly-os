import { adminHasScope, getAuthContext, getPlatformAdmin } from "@/lib/auth";
import {
  broadcastsForTeacher,
  markBroadcastsRead,
  markNotificationsReadForStudent,
  notificationsForStudent,
} from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Role = "student" | "teacher" | "owner";
type Tone = "teacher" | "platform" | "quiz" | "video" | "support" | "activation";

export interface WebNotification {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  sourceLabel: string;
  kindLabel: string;
  tone: Tone;
  actionUrl: string;
  actionLabel: string;
}

function roleOf(request: Request): Role | null {
  const role = new URL(request.url).searchParams.get("role");
  return role === "student" || role === "teacher" || role === "owner" ? role : null;
}

function kindForStudent(kind: string | null | undefined, title: string, body: string): { label: string; tone: Tone } {
  const text = `${kind ?? ""} ${title} ${body}`;
  if (/video|فيديو|محاضرة/.test(text)) return { label: "فيديو", tone: "video" };
  if (/quiz|exam|كويز|اختبار|واجب|تكليف/.test(text)) return { label: "واجب / اختبار", tone: "quiz" };
  if (/result|نتيجة|درجة/.test(text)) return { label: "نتيجة", tone: "quiz" };
  if (/attendance|غياب|حضور/.test(text)) return { label: "حضور وغياب", tone: "teacher" };
  if (/subscription|اشتراك|تفعيل|دفع/.test(text)) return { label: "اشتراك", tone: "activation" };
  return { label: "إشعار", tone: "teacher" };
}

async function studentItems(): Promise<WebNotification[] | Response> {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    return studentAuthErrorResponse(error) ?? Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }
  const items = await notificationsForStudent(student.userId).catch(() => []);
  return items.filter((item) => !item.readAt).slice(0, 10).map((item) => {
    const kind = item.source === "platform"
      ? { label: "إعلان منصة", tone: "platform" as Tone }
      : kindForStudent(item.kind, item.title, item.body);
    const sourceLabel = item.source === "platform"
      ? "من إدارة نظملي"
      : `من ${item.teacherName || "مدرسك"}${item.subject ? ` — ${item.subject}` : ""}${item.groupName ? ` — ${item.groupName}` : ""}`;
    return {
      id: item.id,
      title: item.title,
      body: item.body,
      createdAt: item.createdAt,
      sourceLabel,
      kindLabel: kind.label,
      tone: kind.tone,
      actionUrl: item.actionUrl || "/student/notifications",
      actionLabel: item.actionUrl ? "افتح دلوقتي" : "شوف مركز الإشعارات",
    };
  });
}

async function teacherItems(): Promise<WebNotification[] | Response> {
  const auth = await getAuthContext().catch(() => null);
  if (!auth || auth.trialEnded) return Response.json({ error: "لازم تسجّل دخول الأول." }, { status: 401 });
  const items = await broadcastsForTeacher(auth.teacherId).catch(() => []);
  return items.filter((item) => !item.readAt).slice(0, 10).map((item) => ({
    id: item.id,
    title: item.title,
    body: item.body,
    createdAt: item.createdAt,
    sourceLabel: "من إدارة نظملي",
    kindLabel: "إعلان منصة",
    tone: "platform" as Tone,
    actionUrl: "/dashboard/notifications",
    actionLabel: "افتح مركز الإشعارات",
  }));
}

async function ownerItems(): Promise<WebNotification[] | Response> {
  const adminContext = await getPlatformAdmin().catch(() => null);
  if (!adminContext) return Response.json({ error: "غير مصرح." }, { status: 403 });
  const admin = createAdminClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (name: string): any => (admin as any).from(name);
  const timeout = () => AbortSignal.timeout(5000);
  const items: WebNotification[] = [];

  const [tickets, invoices, videos] = await Promise.all([
    adminHasScope(adminContext, "notifications.manage")
      ? table("support_tickets").select("id, teacher_id, subject, status, priority, created_at")
          .in("status", ["open", "in_progress"]).order("created_at", { ascending: false }).limit(5).abortSignal(timeout())
      : Promise.resolve({ data: [] }),
    adminHasScope(adminContext, "payments.manage")
      ? table("billing_invoices").select("id, invoice_number, audience, plan_name, amount, created_at")
          .eq("status", "pending").order("created_at", { ascending: false }).limit(5).abortSignal(timeout())
      : Promise.resolve({ data: [] }),
    adminHasScope(adminContext, "subscriptions.manage")
      ? table("video_orders").select("id, kind, amount, created_at")
          .eq("status", "pending").order("created_at", { ascending: false }).limit(5).abortSignal(timeout())
      : Promise.resolve({ data: [] }),
  ]);

  const ticketRows = (tickets.data ?? []) as Record<string, unknown>[];
  let teacherNames = new Map<string, string>();
  if (ticketRows.length) {
    const { data } = await table("teachers").select("id, name")
      .in("id", [...new Set(ticketRows.map((row) => String(row.teacher_id)))])
      .abortSignal(timeout());
    teacherNames = new Map(((data ?? []) as { id: string; name: string }[]).map((row) => [row.id, row.name]));
  }
  for (const row of ticketRows) {
    items.push({
      id: `ticket:${row.id}`,
      title: String(row.subject || "رسالة دعم جديدة"),
      body: `من ${teacherNames.get(String(row.teacher_id)) || "مدرس"} — محتاجة ردك${row.priority === "urgent" || row.priority === "high" ? " بسرعة" : ""}.`,
      createdAt: String(row.created_at),
      sourceLabel: "دعم المدرسين",
      kindLabel: row.priority === "urgent" ? "عاجل" : "محتاج رد",
      tone: "support",
      actionUrl: "/owner/notifications",
      actionLabel: "رد دلوقتي",
    });
  }
  for (const row of (invoices.data ?? []) as Record<string, unknown>[]) {
    items.push({
      id: `invoice:${row.id}`,
      title: "طلب تفعيل مستني",
      body: `${row.audience === "teacher" ? "مدرس" : "طالب"} — ${row.plan_name || "اشتراك"}${row.amount ? ` — ${row.amount} جنيه` : ""}.`,
      createdAt: String(row.created_at),
      sourceLabel: "التفعيلات والمدفوعات",
      kindLabel: "محتاج تفعيل",
      tone: "activation",
      actionUrl: "/owner/activations",
      actionLabel: "فعّل دلوقتي",
    });
  }
  for (const row of (videos.data ?? []) as Record<string, unknown>[]) {
    items.push({
      id: `video:${row.id}`,
      title: "طلب فيديو مستني",
      body: `طلب ${row.kind === "reactivation" ? "إعادة تفعيل محاضرة" : "فيديو"}${row.amount ? ` — ${row.amount} جنيه` : ""} محتاج مراجعتك.`,
      createdAt: String(row.created_at),
      sourceLabel: "قسم الفيديو",
      kindLabel: "محتاج مراجعة",
      tone: "video",
      actionUrl: "/owner/video",
      actionLabel: "راجع الطلب",
    });
  }
  return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 10);
}

export async function GET(request: Request) {
  const role = roleOf(request);
  if (!role) return Response.json({ error: "الدور مش واضح." }, { status: 400 });
  const result = role === "student" ? await studentItems() : role === "teacher" ? await teacherItems() : await ownerItems();
  if (result instanceof Response) return result;
  return Response.json({ ok: true, role, unread: result.length, items: result });
}

/** تعليم إشعار كمقروء. مهام المالك لا تُقفل من هنا؛ إخفاؤها مؤقت في الواجهة بس. */
export async function POST(request: Request) {
  let payload: { role?: unknown; ids?: unknown };
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const role = payload.role;
  const ids = Array.isArray(payload.ids) ? payload.ids.filter((id): id is string => typeof id === "string").slice(0, 20) : [];
  if (!ids.length) return Response.json({ ok: true });
  if (role === "student") {
    let student;
    try {
      student = await requireApiStudent();
    } catch (error) {
      return studentAuthErrorResponse(error) ?? Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
    }
    await markNotificationsReadForStudent(student.userId, ids).catch(() => false);
    return Response.json({ ok: true });
  }
  if (role === "teacher") {
    const auth = await getAuthContext().catch(() => null);
    if (!auth) return Response.json({ error: "لازم تسجّل دخول الأول." }, { status: 401 });
    const mine = await broadcastsForTeacher(auth.teacherId).catch(() => []);
    const allowed = new Set(mine.map((item) => item.id));
    await markBroadcastsRead(auth.teacherId, ids.filter((id) => allowed.has(id))).catch(() => undefined);
    return Response.json({ ok: true });
  }
  if (role === "owner") {
    const adminContext = await getPlatformAdmin().catch(() => null);
    if (!adminContext) return Response.json({ error: "غير مصرح." }, { status: 403 });
    return Response.json({ ok: true, snoozed: true });
  }
  return Response.json({ error: "الدور مش واضح." }, { status: 400 });
}
