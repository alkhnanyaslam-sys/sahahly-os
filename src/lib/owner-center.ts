import { createAdminClient } from "@/lib/supabase/server";
import { getPlatformAdmin } from "@/lib/auth";

/** أدوات مشتركة لمركز تحكم المالك: فرض، تدقيق، ترقيم، تصدير. */

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export const OWNER_HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
} as const;

export function ownerJson(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: OWNER_HEADERS });
}

/**
 * تسجيل إجراء إداري في admin_audit_log — لا يوقف الإجراء عند فشله.
 * الفاعل ودوره بيتسجلوا تلقائيًا من جلسة الإدارة الحالية، فكل إجراء
 * (مالك أو طاقم) معروف مين عمله وبأي دور.
 */
export async function auditOwnerAction(input: {
  action: string;
  entityType: string;
  entityId?: string | null;
  outcome?: string;
  details?: Record<string, unknown>;
  /** فاعل صريح (platform_admins.user_id) لما يكون معروفًا من حارس الـAPI أو مفيش جلسة إدارة. */
  actorId?: string | null;
}): Promise<void> {
  try {
    const actor =
      input.actorId !== undefined
        ? { userId: input.actorId, role: null as string | null }
        : await getPlatformAdmin()
            .then((admin) =>
              admin
                ? { userId: admin.userId as string | null, role: admin.role as string | null }
                : { userId: null, role: null }
            )
            .catch(() => ({ userId: null, role: null }));
    const admin = createAdminClient();
    // eslint-disable-next-line
    await (admin.from("admin_audit_log") as any).insert({
      actor_id: actor.userId,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      outcome: input.outcome ?? "success",
      details: { ...(input.details ?? {}), actor_role: actor.role },
    });
  } catch {
    // التدقيق مهم لكنه لا يعطّل الإجراء نفسه.
  }
}

export type PageParams = { page: number; pageSize: number; from: number; to: number };

export function parsePage(searchParams: URLSearchParams, defaultSize = 25): PageParams {
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(searchParams.get("pageSize")) || defaultSize));
  return { page, pageSize, from: (page - 1) * pageSize, to: page * pageSize - 1 };
}

export function pageCount(total: number | null, pageSize: number): number {
  return Math.max(1, Math.ceil((total ?? 0) / pageSize));
}

/** مهلة إلغاء حقيقية لاستعلامات اللوحة حتى لا تعلّق الصفحة عند تشبع القاعدة. */
export function ownerTimeout(ms = 6000): AbortSignal {
  return AbortSignal.timeout(ms);
}

export function csvResponse(filename: string, headers: string[], rows: (string | number | null)[][]): Response {
  const escape = (value: string | number | null) => {
    let text = value === null ? "" : String(value);
    // حقن صيغ جداول البيانات: اسم طالب/مدرس يبدأ بـ = أو + أو - أو @
    // (أو مسافات/تاب قبلها) كان هيتنفذ كصيغة لما المالك يفتح التصدير
    // في Excel/Sheets. البادئة ' بتخليه نص حرفي من غير ما تغيّر المعنى.
    if (/^[\s\t\r]*[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const body = "\uFEFF" + [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
  return new Response(body, {
    headers: {
      ...OWNER_HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

/** نطاق فترة التحليلات: اليوم/7/30/90/سنة/مخصص. */
export type RangeKey = "today" | "7d" | "30d" | "90d" | "year" | "custom";

export function resolveRange(searchParams: URLSearchParams): { key: RangeKey; from: Date; to: Date; prevFrom: Date; prevTo: Date } {
  const key = (searchParams.get("range") as RangeKey) || "30d";
  const now = new Date();
  const to = new Date(now);
  let from: Date;
  if (key === "custom") {
    from = new Date(searchParams.get("from") || now.toISOString());
    const customTo = searchParams.get("to");
    if (customTo) to.setTime(new Date(customTo).getTime());
  } else if (key === "today") {
    from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else if (key === "year") {
    from = new Date(now.getFullYear(), 0, 1);
  } else {
    const days = key === "7d" ? 7 : key === "90d" ? 90 : 30;
    from = new Date(now.getTime() - days * 86400000);
  }
  const span = to.getTime() - from.getTime();
  return { key, from, to, prevFrom: new Date(from.getTime() - span), prevTo: new Date(from.getTime()) };
}

export function deltaPercent(current: number, previous: number): number | null {
  if (!previous) return current ? null : 0;
  return Math.round(((current - previous) / previous) * 100);
}
