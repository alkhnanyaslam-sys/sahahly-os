import { currentUserRole } from "@/lib/current-role";
import { isSameOrigin } from "@/lib/owner-center";
import { isUsageEvent, recordUsage, usageEventMatchesRole } from "@/lib/usage-analytics";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * عدّاد استخدام مجمّع: يقبل حدثًا من قائمة مغلقة فقط، ويشتق الدور من
 * الجلسة، ويزيد عدّاد (يوم × حدث × دور). لا يُخزَّن أي معرّف أو IP أو
 * User-Agent. العميل يبعت مرة واحدة لكل قسم في اليوم.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "غير مسموح." }, { status: 403 });
  }
  const user = await currentUserRole();
  if (!user) return Response.json({ error: "لازم تسجّل دخول الأول." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const event = (body as { event?: unknown } | null)?.event;
  if (!isUsageEvent(event) || !usageEventMatchesRole(event, user.role)) {
    return Response.json({ error: "حدث غير معروف." }, { status: 400 });
  }
  // حد سخي ضد الإساءة؛ العدّ نفسه مجمّع ولا يحمل هوية.
  if (!(await allowRequest("usage-beacon", user.userId, 3600, 120))) {
    return Response.json({ ok: true, counted: false });
  }
  await recordUsage(event, user.role);
  return Response.json({ ok: true, counted: true });
}
