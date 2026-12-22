import { ApiAuthError, getPlatformAdmin, requireApiAdminScope, type AdminScope } from "@/lib/auth";
import { auditOwnerAction, isSameOrigin, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * أدوات مشتركة لأقسام مركز تحكم المالك: الاختبارات/النتائج/المهام/
 * الإعدادات/التدقيق/النسخ الاحتياطي.
 *
 * جداول كثيرة هنا (exam_rounds, ingestion_*, ai_provider_log,
 * admin_audit_log, platform_settings, question_bank, source_books)
 * غير موجودة في أنواع Database المولّدة، فنصل إليها عبر anyTable
 * مع select صريح بالأعمدة الآمنة فقط — لا select("*") أبدًا،
 * خصوصًا platform_settings التي فيها أعمدة أسرار.
 */

// eslint-disable-next-line
export type AnyTable = any;

export function anyTable(admin: ReturnType<typeof createAdminClient>, name: string): AnyTable {
  // eslint-disable-next-line
  return (admin as any).from(name);
}

/**
 * حارس API موحّد: نفس الأصل + جلسة إدارة + نطاق الدور المطلوب.
 * يرجّع Response عند الرفض، ومحاولة إداري معروف لنطاق مش مسموح له
 * بتتسجل في سجل التدقيق.
 */
export async function guardOwnerApi(
  request: Request,
  scope: AdminScope
): Promise<Response | null> {
  const { denied } = await guardOwnerApiActor(request, scope);
  return denied;
}

/**
 * نفس الحارس لكنه يرجّع هوية الفاعل ودوره، لربط الملكية والتدقيق
 * بالفاعل الفعلي بدل قبول أي معرّف من العميل.
 */
export async function guardOwnerApiActor(
  request: Request,
  scope: AdminScope
): Promise<{ denied: Response | null; actorId: string | null; role: string | null }> {
  if (!isSameOrigin(request)) {
    return { denied: ownerJson({ error: "الطلب ده مش مسموح من هنا." }, 403), actorId: null, role: null };
  }
  try {
    const actor = await requireApiAdminScope(scope);
    return { denied: null, actorId: actor.userId, role: actor.role };
  } catch (error) {
    if (error instanceof ApiAuthError) {
      const actor = await getPlatformAdmin().catch(() => null);
      if (actor) {
        await auditOwnerAction({
          action: "admin.scope.denied",
          entityType: "admin_scope",
          entityId: scope,
          outcome: "blocked",
          details: { path: new URL(request.url).pathname, method: request.method },
        });
      }
      return { denied: ownerJson({ error: error.message }, error.status), actorId: null, role: null };
    }
    return { denied: ownerJson({ error: "مش عارفين نتأكد من حسابك." }, 500), actorId: null, role: null };
  }
}

/** هروب أحرف ilike الخاصة حتى لا يتحول بحث المستخدم إلى نمط. */
export function likePattern(value: string): string {
  return `%${value.replace(/[%_\\]/g, (ch) => `\\${ch}`)}%`;
}

export function cleanParam(value: string | undefined, max = 120): string {
  return (value ?? "").trim().slice(0, max);
}

export function pct(part: number | null | undefined, whole: number | null | undefined): number | null {
  if (part === null || part === undefined || !whole) return null;
  return Math.round((part / whole) * 100);
}

export function avg(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10;
}

/** أسماء الطلاب من student_profiles دفعة واحدة (لا استعلام لكل صف). */
export async function studentNames(
  admin: ReturnType<typeof createAdminClient>,
  userIds: (string | null | undefined)[]
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))].slice(0, 200);
  const map = new Map<string, string>();
  if (ids.length === 0) return map;
  const { data } = await admin
    .from("student_profiles")
    .select("user_id, full_name")
    .in("user_id", ids)
    .abortSignal(ownerTimeout());
  for (const row of (data ?? []) as { user_id: string; full_name: string }[]) {
    map.set(row.user_id, row.full_name);
  }
  return map;
}

/** أسماء المدرسين دفعة واحدة. */
export async function teacherNames(
  admin: ReturnType<typeof createAdminClient>,
  teacherIds: (string | null | undefined)[]
): Promise<Map<string, string>> {
  const ids = [...new Set(teacherIds.filter((id): id is string => Boolean(id)))].slice(0, 200);
  const map = new Map<string, string>();
  if (ids.length === 0) return map;
  const { data } = await admin
    .from("teachers")
    .select("id, name")
    .in("id", ids)
    .abortSignal(ownerTimeout());
  for (const row of (data ?? []) as { id: string; name: string }[]) {
    map.set(row.id, row.name);
  }
  return map;
}

export const QUIZ_STATUS_LABELS: Record<string, string> = {
  generating: "بيتولّد",
  ready: "جاهز",
  in_progress: "جارٍ",
  submitted: "اتسلّم",
  expired: "منتهي",
  failed: "فشل",
  finished: "خلص",
};

export const QUIZ_SOURCE_LABELS: Record<string, string> = {
  ai: "ذكاء اصطناعي",
  mistakes: "من الأخطاء",
  bank: "من البنك",
};

export const ASSESSMENT_TYPE_LABELS: Record<string, string> = {
  homework: "واجب",
  quiz: "كويز",
  mock_exam: "امتحان تجريبي",
};

export const SUBMISSION_STATUS_LABELS: Record<string, string> = {
  pending_ai: "مستني تصحيح AI",
  needs_review: "محتاج مراجعة",
  approved: "معتمد",
  sent_to_parent: "اتبعت لولي الأمر",
};

export function statusTone(status: string): "success" | "warning" | "danger" | "quiet" | "sky" {
  if (["submitted", "finished", "approved", "sent_to_parent", "COMPLETED", "success"].includes(status)) return "success";
  if (["failed", "FAILED", "failure", "blocked"].includes(status)) return "danger";
  if (["in_progress", "ready", "generating", "PROCESSING", "EXTRACTING", "SOLVING", "VALIDATING", "needs_review", "NEEDS_REVIEW", "PARTIALLY_COMPLETED", "pending_ai"].includes(status)) return "warning";
  if (["QUEUED", "DISCOVERED"].includes(status)) return "sky";
  return "quiet";
}

/** فترة النتائج: 7/30/90/الكل أو من/إلى صريحين. */
export function resolvePeriod(params: Record<string, string | undefined>): {
  key: string;
  fromIso: string | null;
  toIso: string | null;
} {
  const from = cleanParam(params.from, 30);
  const to = cleanParam(params.to, 30);
  if (from || to) {
    const fromDate = from ? new Date(`${from}T00:00:00`) : null;
    const toDate = to ? new Date(`${to}T23:59:59`) : null;
    return {
      key: "custom",
      fromIso: fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate.toISOString() : null,
      toIso: toDate && !Number.isNaN(toDate.getTime()) ? toDate.toISOString() : null,
    };
  }
  const key = ["7", "30", "90", "all"].includes(params.period ?? "") ? (params.period as string) : "30";
  if (key === "all") return { key, fromIso: null, toIso: null };
  const days = Number(key);
  return { key, fromIso: new Date(Date.now() - days * 86400000).toISOString(), toIso: null };
}
