import { createAdminClient } from "@/lib/supabase/server";
import {
  encryptPushPayload,
  vapidAuthorization,
  type VapidKeys,
} from "@/lib/web-push-crypto";

export {
  base64UrlDecode,
  base64UrlEncode,
  encryptPushPayload,
  vapidAuthorization,
  type VapidKeys,
} from "@/lib/web-push-crypto";

/**
 * إشعارات ويب (Web Push) خادمية — بموافقة المستخدم فقط.
 *
 * - الاشتراك لا يحدث إلا بضغطة صريحة من المستخدم في الإعدادات
 *   (Notification.requestPermission من المتصفح نفسه).
 * - أحداث حقيقية فقط: نتيجة معتمدة / واجب جديد / إعلان منشور.
 *   لا رسائل تسويقية ولا تذكيرات متكررة من هذا المسار.
 * - مفاتيح VAPID: من بيئة الإنتاج (VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY/
 *   VAPID_SUBJECT) إن ضُبطت، وإلا من platform_settings الخادمي
 *   (vapid_public/vapid_private/vapid_subject). لا أسرار في الكود أبدًا،
 *   والمفتاح الخاص لا يصل للمتصفح؛ العام فقط يُعرض للاشتراك.
 * - التنفيذ RFC 8291 (aes128gcm) + RFC 8292 (VAPID) بمكتبة node:crypto
 *   فقط، بلا تبعية خارجية جديدة.
 * - كل إرسال له dedupe_key اختياري يمنع تكرار نفس الحدث، والاشتراكات
 *   المنتهية (404/410 من خدمة الدفع) تُحذف فورًا.
 */

export type PushCategory = "result" | "homework" | "announcement";

export interface PushPayload {
  title: string;
  body: string;
  /** مسار داخلي فقط يبدأ بـ / — يُتحقق منه في الـservice worker أيضًا. */
  url: string;
  tag: string;
}

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

const CATEGORY_COLUMN: Record<PushCategory, string> = {
  result: "notify_result",
  homework: "notify_homework",
  announcement: "notify_announcement",
};

/** سقف اشتراكات لكل إرسال واحد حمايةً للخادم والقاعدة. */
const MAX_SUBSCRIPTIONS_PER_SEND = 1000;
const SEND_CONCURRENCY = 20;

let vapidCache: { keys: VapidKeys | null; at: number } | null = null;

/** مفاتيح VAPID خادميًا فقط؛ null يعني الإشعارات غير مهيأة بعد. */
export async function getVapidKeys(): Promise<VapidKeys | null> {
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPublic && envPrivate) {
    return {
      publicKey: envPublic,
      privateKey: envPrivate,
      subject: process.env.VAPID_SUBJECT?.trim() || "mailto:support@sahahly-os.vercel.app",
    };
  }
  if (vapidCache && Date.now() - vapidCache.at < 5 * 60 * 1000) return vapidCache.keys;
  let keys: VapidKeys | null = null;
  try {
    const admin = createAdminClient();
    // eslint-disable-next-line
    const { data } = await (admin as any)
      .from("platform_settings")
      .select("vapid_public, vapid_private, vapid_subject")
      .limit(1)
      .abortSignal(AbortSignal.timeout(5000))
      .maybeSingle();
    if (data?.vapid_public && data?.vapid_private) {
      keys = {
        publicKey: String(data.vapid_public).trim(),
        privateKey: String(data.vapid_private).trim(),
        subject: String(data.vapid_subject ?? "").trim() || "mailto:support@sahahly-os.vercel.app",
      };
    }
  } catch {
    keys = null;
  }
  vapidCache = { keys, at: Date.now() };
  return keys;
}

/** المفتاح العام فقط — آمن للعرض على المتصفح لبدء الاشتراك. */
export async function vapidPublicKey(): Promise<string | null> {
  return (await getVapidKeys())?.publicKey ?? null;
}

export type PushSendOutcome = "sent" | "gone" | "failed";

/** إرسال لاشتراك واحد؛ لا يرمي أبدًا — النتيجة تُرجع للعدّ والتنظيف. */
export async function sendToSubscription(
  subscription: PushSubscriptionRow,
  payload: PushPayload,
  keys: VapidKeys
): Promise<PushSendOutcome> {
  try {
    const body = encryptPushPayload(
      subscription,
      Buffer.from(JSON.stringify(payload), "utf8")
    );
    const response = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: vapidAuthorization(subscription.endpoint, keys),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "86400",
        Urgency: "normal",
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404 || response.status === 410) return "gone";
    return response.ok || response.status === 201 ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

export interface PushSendSummary {
  configured: boolean;
  attempted: number;
  sent: number;
  removed: number;
  deduped: boolean;
}

const EMPTY: PushSendSummary = { configured: false, attempted: 0, sent: 0, removed: 0, deduped: false };

async function claimDedupe(dedupeKey: string): Promise<boolean> {
  try {
    const admin = createAdminClient();
    // eslint-disable-next-line
    const { error } = await (admin as any)
      .from("push_deliveries")
      .insert({ dedupe_key: dedupeKey });
    // 23505 = الحدث اتبعت قبل كده؛ أي خطأ آخر (جدول غائب قبل الهجرة)
    // لا يمنع الإرسال لكنه يُسجَّل ضمنيًا بغياب المنع.
    return !error || error.code !== "23505";
  } catch {
    return true;
  }
}

async function deliver(
  subscriptions: PushSubscriptionRow[],
  payload: PushPayload,
  keys: VapidKeys
): Promise<PushSendSummary> {
  let sent = 0;
  const goneIds: string[] = [];
  for (let i = 0; i < subscriptions.length; i += SEND_CONCURRENCY) {
    const batch = subscriptions.slice(i, i + SEND_CONCURRENCY);
    const outcomes = await Promise.all(batch.map((sub) => sendToSubscription(sub, payload, keys)));
    outcomes.forEach((outcome, index) => {
      if (outcome === "sent") sent += 1;
      if (outcome === "gone") goneIds.push(batch[index].id);
    });
  }
  if (goneIds.length) {
    try {
      const admin = createAdminClient();
      // eslint-disable-next-line
      await (admin as any).from("push_subscriptions").delete().in("id", goneIds);
    } catch {
      /* التنظيف أفضل جهد */
    }
  }
  return {
    configured: true,
    attempted: subscriptions.length,
    sent,
    removed: goneIds.length,
    deduped: false,
  };
}

/**
 * إرسال لمستخدمين محددين ممن فعّلوا الفئة دي بأنفسهم.
 * فشل الإشعار لا يفشل العملية الأصلية أبدًا (لا يرمي).
 */
export async function sendPushToUsers(
  userIds: string[],
  category: PushCategory,
  payload: PushPayload,
  dedupeKey?: string
): Promise<PushSendSummary> {
  try {
    const unique = [...new Set(userIds.filter(Boolean))];
    if (!unique.length) return { ...EMPTY, configured: true };
    const keys = await getVapidKeys();
    if (!keys) return EMPTY;
    if (dedupeKey && !(await claimDedupe(dedupeKey))) {
      return { ...EMPTY, configured: true, deduped: true };
    }
    const admin = createAdminClient();
    // eslint-disable-next-line
    const { data, error } = await (admin as any)
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .in("user_id", unique)
      .eq(CATEGORY_COLUMN[category], true)
      .limit(MAX_SUBSCRIPTIONS_PER_SEND)
      .abortSignal(AbortSignal.timeout(8000));
    if (error || !data?.length) return { ...EMPTY, configured: true };
    return deliver(data as PushSubscriptionRow[], payload, keys);
  } catch {
    return EMPTY;
  }
}

/**
 * إرسال إعلان منشور للمشتركين حسب الدور (all/students/teachers فقط؛
 * الاستهدافات الأدق تبقى داخل المنصة حتى لا يصل إعلان لغير جمهوره).
 */
export async function sendPushAnnouncement(
  audience: "all" | "students" | "teachers",
  payload: PushPayload,
  dedupeKey: string
): Promise<PushSendSummary> {
  try {
    const keys = await getVapidKeys();
    if (!keys) return EMPTY;
    if (!(await claimDedupe(dedupeKey))) return { ...EMPTY, configured: true, deduped: true };
    const admin = createAdminClient();
    // eslint-disable-next-line
    let query = (admin as any)
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .eq("notify_announcement", true)
      .limit(MAX_SUBSCRIPTIONS_PER_SEND);
    if (audience === "students") query = query.eq("role", "student");
    if (audience === "teachers") query = query.eq("role", "teacher");
    const { data, error } = await query.abortSignal(AbortSignal.timeout(8000));
    if (error || !data?.length) return { ...EMPTY, configured: true };
    return deliver(data as PushSubscriptionRow[], payload, keys);
  } catch {
    return EMPTY;
  }
}

/** معرّفات بوابة الطلاب عند مدرس (أو مجموعة) — للإشعار بالواجب/الإعلان. */
export async function studentPortalIdsForTeacher(
  teacherId: string,
  groupId: string | null
): Promise<string[]> {
  try {
    const admin = createAdminClient();
    let query = admin
      .from("students")
      .select("portal_user_id")
      .eq("teacher_id", teacherId)
      .not("portal_user_id", "is", null)
      .limit(MAX_SUBSCRIPTIONS_PER_SEND);
    if (groupId) query = query.eq("group_id", groupId);
    const { data, error } = await query.abortSignal(AbortSignal.timeout(8000));
    if (error || !data) return [];
    return data.map((row) => row.portal_user_id as string).filter(Boolean);
  } catch {
    return [];
  }
}
