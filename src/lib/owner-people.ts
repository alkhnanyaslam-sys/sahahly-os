import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import {
  TEACHER_PLAN_LABELS,
  SUBSCRIPTION_LABELS,
  type PersonRow,
  type PersonType,
} from "@/lib/owner-people-shared";

export * from "@/lib/owner-people-shared";

/** أدوات مشتركة لصفحات الأشخاص والاشتراكات والمدفوعات في مركز المالك. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTable = any;

export function table(name: string): AnyTable {
  // جداول المنصة أحدث من أنواع Database المولّدة (plan/is_suspended/entitlements…)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (createAdminClient().from(name) as any);
}

/** تنقية نص البحث قبل حقنه في or() الخاصة بـ PostgREST. */
export function cleanSearch(raw: string | undefined | null): string {
  return (raw ?? "").replace(/[%_,()\\"]/g, " ").trim().slice(0, 80);
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/** عدّاد آمن: صفر عند أي فشل بدل كسر الصفحة. */
export async function countTable(
  name: string,
  apply?: (q: AnyTable) => AnyTable,
  idColumn = "id"
): Promise<number> {
  try {
    let q = table(name).select(idColumn, { count: "exact", head: true });
    if (apply) q = apply(q);
    const { count } = await q.abortSignal(ownerTimeout());
    return count ?? 0;
  } catch {
    return 0;
  }
}

export interface PeopleFilters {
  q: string;
  type: PersonType | "all";
  status: string;
  from: string;
  to: string;
  sort: "newest" | "oldest" | "name";
}

export function parsePeopleFilters(sp: Record<string, string | undefined>): PeopleFilters {
  const type = sp.type === "teacher" || sp.type === "platform" || sp.type === "center" ? sp.type : "all";
  const sort = sp.sort === "oldest" || sp.sort === "name" ? sp.sort : "newest";
  return {
    q: cleanSearch(sp.q),
    type,
    status: sp.status ?? "all",
    from: sp.from ?? "",
    to: sp.to ?? "",
    sort,
  };
}

const FETCH_CAP = 1000;

function dateBounds(q: AnyTable, f: PeopleFilters): AnyTable {
  let out = q;
  if (f.from) out = out.gte("created_at", f.from);
  if (f.to) out = out.lte("created_at", `${f.to}T23:59:59`);
  return out;
}

async function fetchTeachers(f: PeopleFilters, limit: number): Promise<{ rows: PersonRow[]; total: number }> {
  if (f.status === "inactive") return { rows: [], total: 0 };
  let q = table("teachers").select(
    "id, name, subject, phone, plan, subscription_status, is_suspended, created_at",
    { count: "exact" }
  );
  if (f.q) q = q.or(`name.ilike.%${f.q}%,phone.ilike.%${f.q}%`);
  if (f.status === "suspended") q = q.eq("is_suspended", true);
  else if (["trial", "active", "expired"].includes(f.status))
    q = q.eq("subscription_status", f.status).eq("is_suspended", false);
  q = dateBounds(q, f);
  q = q.order(f.sort === "name" ? "name" : "created_at", { ascending: f.sort !== "newest" }).limit(limit);
  const { data, count } = await q.abortSignal(ownerTimeout());
  const rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    key: `teacher:${r.id}`,
    type: "teacher" as const,
    id: String(r.id),
    name: String(r.name ?? "—"),
    phone: (r.phone as string) ?? null,
    detail: [r.subject, TEACHER_PLAN_LABELS[String(r.plan)] ?? r.plan].filter(Boolean).join(" · ") || null,
    statusLabel: r.is_suspended ? "موقوف" : SUBSCRIPTION_LABELS[String(r.subscription_status)] ?? "—",
    statusTone: (r.is_suspended
      ? "danger"
      : r.subscription_status === "active"
        ? "success"
        : r.subscription_status === "trial"
          ? "warning"
          : "quiet") as PersonRow["statusTone"],
    createdAt: String(r.created_at),
    href: `/owner/teachers/${r.id}`,
  }));
  return { rows, total: count ?? rows.length };
}

async function fetchPlatform(f: PeopleFilters, limit: number): Promise<{ rows: PersonRow[]; total: number }> {
  if (["suspended", "trial", "expired", "inactive"].includes(f.status)) return { rows: [], total: 0 };
  let q = table("student_profiles").select(
    "user_id, full_name, whatsapp, plan, study_language, grade_id, created_at",
    { count: "exact" }
  );
  if (f.q) q = q.or(`full_name.ilike.%${f.q}%,whatsapp.ilike.%${f.q}%`);
  q = dateBounds(q, f);
  q = q
    .order(f.sort === "name" ? "full_name" : "created_at", { ascending: f.sort !== "newest" })
    .limit(limit);
  const { data, count } = await q.abortSignal(ownerTimeout());
  const planLabels: Record<string, string> = { free: "مجانية", smart: "ذكية", camp: "معسكر" };
  const rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    key: `platform:${r.user_id}`,
    type: "platform" as const,
    id: String(r.user_id),
    name: String(r.full_name ?? "—"),
    phone: (r.whatsapp as string) ?? null,
    detail: `باقة ${planLabels[String(r.plan ?? "free")] ?? r.plan}`,
    statusLabel: "نشط",
    statusTone: "success" as const,
    createdAt: String(r.created_at),
    href: `/owner/students/${r.user_id}`,
  }));
  return { rows, total: count ?? rows.length };
}

async function fetchCenter(f: PeopleFilters, limit: number): Promise<{ rows: PersonRow[]; total: number }> {
  if (["trial", "expired"].includes(f.status)) return { rows: [], total: 0 };
  let q = table("students").select(
    "id, name, student_phone, parent_phone, is_active, teacher_id, created_at",
    { count: "exact" }
  );
  if (f.q) q = q.or(`name.ilike.%${f.q}%,student_phone.ilike.%${f.q}%,parent_phone.ilike.%${f.q}%`);
  if (f.status === "active") q = q.eq("is_active", true);
  if (f.status === "inactive" || f.status === "suspended") q = q.eq("is_active", false);
  q = dateBounds(q, f);
  q = q.order(f.sort === "name" ? "name" : "created_at", { ascending: f.sort !== "newest" }).limit(limit);
  const { data, count } = await q.abortSignal(ownerTimeout());
  const raw = (data ?? []) as Record<string, unknown>[];
  const teacherIds = [...new Set(raw.map((r) => String(r.teacher_id)))];
  const names = new Map<string, string>();
  if (teacherIds.length) {
    const { data: teachers } = await table("teachers")
      .select("id, name")
      .in("id", teacherIds)
      .abortSignal(ownerTimeout());
    for (const t of (teachers ?? []) as { id: string; name: string }[]) names.set(t.id, t.name);
  }
  const rows = raw.map((r) => ({
    key: `center:${r.id}`,
    type: "center" as const,
    id: String(r.id),
    name: String(r.name ?? "—"),
    phone: (r.student_phone as string) ?? (r.parent_phone as string) ?? null,
    detail: names.get(String(r.teacher_id)) ? `مدرس: ${names.get(String(r.teacher_id))}` : null,
    statusLabel: r.is_active ? "نشط" : "موقوف",
    statusTone: (r.is_active ? "success" : "quiet") as PersonRow["statusTone"],
    createdAt: String(r.created_at),
    href: `/owner/students?tab=center&q=${encodeURIComponent(String(r.name ?? ""))}`,
  }));
  return { rows, total: count ?? rows.length };
}

/**
 * جدول موحد: كل نوع بيترشح في القاعدة، والدمج والترقيم في الذاكرة بسقف
 * FETCH_CAP لكل نوع — الإجمالي المعروض من عدّادات القاعدة الحقيقية.
 */
export async function fetchPeople(
  f: PeopleFilters,
  page: number,
  pageSize: number
): Promise<{ rows: PersonRow[]; total: number; capped: boolean }> {
  const wanted: PersonType[] = f.type === "all" ? ["teacher", "platform", "center"] : [f.type];
  const fetchers = { teacher: fetchTeachers, platform: fetchPlatform, center: fetchCenter };
  const results = await Promise.all(wanted.map((t) => fetchers[t](f, FETCH_CAP)));
  const total = results.reduce((sum, r) => sum + r.total, 0);
  const capped = results.some((r) => r.total > FETCH_CAP);
  const merged = results.flatMap((r) => r.rows);
  merged.sort((a, b) =>
    f.sort === "name"
      ? a.name.localeCompare(b.name, "ar")
      : f.sort === "oldest"
        ? a.createdAt.localeCompare(b.createdAt)
        : b.createdAt.localeCompare(a.createdAt)
  );
  const from = (page - 1) * pageSize;
  return { rows: merged.slice(from, from + pageSize), total, capped };
}

/** كل الصفوف المفلترة للتصدير (بسقف FETCH_CAP لكل نوع). */
export async function fetchPeopleForExport(f: PeopleFilters): Promise<PersonRow[]> {
  const { rows } = await fetchPeople(f, 1, FETCH_CAP * 3);
  return rows;
}

/* ============================ قوائم مفصلة ============================ */

export interface TeacherRow {
  id: string;
  name: string;
  subject: string | null;
  phone: string | null;
  plan: string;
  subscription_status: string;
  is_suspended: boolean;
  trial_ends_at: string | null;
  created_at: string;
}

export function teacherQuery(sp: Record<string, string | undefined>): AnyTable {
  let q = table("teachers").select(
    "id, name, subject, phone, plan, subscription_status, is_suspended, trial_ends_at, created_at",
    { count: "exact" }
  );
  const search = cleanSearch(sp.q);
  if (search) q = q.or(`name.ilike.%${search}%,phone.ilike.%${search}%,subject.ilike.%${search}%`);
  if (sp.plan && ["starter", "pro", "center"].includes(sp.plan)) q = q.eq("plan", sp.plan);
  if (sp.status === "suspended") q = q.eq("is_suspended", true);
  else if (sp.status && ["trial", "active", "expired"].includes(sp.status))
    q = q.eq("subscription_status", sp.status).eq("is_suspended", false);
  const sort = sp.sort === "oldest" || sp.sort === "name" ? sp.sort : "newest";
  return q.order(sort === "name" ? "name" : "created_at", { ascending: sort !== "newest" });
}

export interface PlatformStudentRow {
  user_id: string;
  full_name: string;
  age: number | null;
  study_language: string | null;
  whatsapp: string | null;
  country: string | null;
  stage_id: string | null;
  grade_id: string | null;
  track_id: string | null;
  plan: string | null;
  created_at: string;
}

export function platformStudentQuery(sp: Record<string, string | undefined>): AnyTable {
  let q = table("student_profiles").select(
    "user_id, full_name, age, study_language, whatsapp, country, stage_id, grade_id, track_id, plan, created_at",
    { count: "exact" }
  );
  const search = cleanSearch(sp.q);
  if (search) q = q.or(`full_name.ilike.%${search}%,whatsapp.ilike.%${search}%`);
  if (sp.plan && ["free", "smart", "camp"].includes(sp.plan)) q = q.eq("plan", sp.plan);
  if (sp.stage) q = q.eq("stage_id", sp.stage);
  if (sp.language && ["ar", "en", "fr", "de"].includes(sp.language))
    q = q.eq("study_language", sp.language);
  const sort = sp.sort === "oldest" || sp.sort === "name" ? sp.sort : "newest";
  return q.order(sort === "name" ? "full_name" : "created_at", { ascending: sort !== "newest" });
}

export interface CenterStudentRow {
  id: string;
  teacher_id: string;
  group_id: string | null;
  student_code: string | null;
  name: string;
  student_phone: string | null;
  parent_phone: string | null;
  is_active: boolean;
  created_at: string;
}

export function centerStudentQuery(sp: Record<string, string | undefined>): AnyTable {
  let q = table("students").select(
    "id, teacher_id, group_id, student_code, name, student_phone, parent_phone, is_active, created_at",
    { count: "exact" }
  );
  const search = cleanSearch(sp.q);
  if (search)
    q = q.or(`name.ilike.%${search}%,student_phone.ilike.%${search}%,parent_phone.ilike.%${search}%,student_code.ilike.%${search}%`);
  if (sp.status === "active") q = q.eq("is_active", true);
  if (sp.status === "inactive") q = q.eq("is_active", false);
  return q.order("created_at", { ascending: sp.sort === "oldest" });
}

export interface PaymentRow {
  id: string;
  teacher_id: string;
  student_id: string;
  month: string;
  amount: number;
  status: string;
  paid_at: string | null;
  created_at: string | null;
}

export function paymentQuery(sp: Record<string, string | undefined>): AnyTable {
  let q = table("payments").select(
    "id, teacher_id, student_id, month, amount, status, paid_at, created_at",
    { count: "exact" }
  );
  if (sp.month && /^\d{4}-\d{2}$/.test(sp.month)) q = q.eq("month", sp.month);
  if (sp.status && ["paid", "partial", "unpaid"].includes(sp.status)) q = q.eq("status", sp.status);
  if (sp.teacher && isUuid(sp.teacher)) q = q.eq("teacher_id", sp.teacher);
  return q.order("month", { ascending: false }).order("created_at", { ascending: false });
}

/** أسماء مدرسين/طلاب سناتر لمجموعة معرفات — لعرض المدفوعات والاستحقاقات. */
export async function namesFor(
  name: "teachers" | "students",
  ids: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = [...new Set(ids)].filter(Boolean).slice(0, 500);
  if (!unique.length) return map;
  try {
    const { data } = await table(name).select("id, name").in("id", unique).abortSignal(ownerTimeout());
    for (const row of (data ?? []) as { id: string; name: string }[]) map.set(row.id, row.name);
  } catch {
    // الاسم تجميلي؛ المعرف يفضل ظاهرًا عند الفشل.
  }
  return map;
}
