/**
 * رفع من المتصفح للتخزين مباشرة، بسيرفر بيفتح الطريق وبيتحقق من النتيجة.
 *
 * السبب: Vercel بترفض أي طلب أكبر من 4.5 ميجابايت على دوال السيرفر (والـ20
 * ميجا نسخة تجريبية بتتفعّل يدويًا، وEdge بيفضل على 4.5). أي راوت بيقرا الملف
 * من `request.formData()` بيرفض كل ملف أكبر من كده قبل ما كوده يشتغل أصلاً،
 * والطالب بيشوف فشل عام. الحل هو المسار الرسمي: المتصفح بيرفع للتخزين برابط
 * موقّع، والسيرفر بعد كده بيقرا الكائن ويتحقق منه.
 *
 * التنفيذ هنا واحد لكل المنصة: مواد الطالب النهاردة، وأي مسار تاني (زي
 * المسابقة) بياخده من هنا بدل ما يكتب نسخة تانية بتفرق بعد شهر.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

/** مدة صلاحية رابط الرفع الموقّع. ساعة كفاية لجلسة رفع واحدة. */
const TICKET_TTL_SECONDS = 3600;

export interface UploadTicket {
  /** المسار داخل الـbucket، وهو اللي السيرفر بياخده بعدين للتحقق. */
  path: string;
  /** الرابط اللي المتصفح بيرفع عليه. */
  signedUrl: string;
  /** التوكن اللي بيرفع بيه لو العميل بيستخدم supabase-js مباشرة. */
  token: string;
}

/**
 * بيفتح طريق رفع لملف واحد. مابيتحققش من المحتوى - ده بيحصل في `readStoredObject`
 * بعد الرفع، لأن السيرفر مابيشوفش البايتات قبل كده خلاص.
 */
export async function createUploadTicket(
  admin: SupabaseClient,
  bucket: string,
  path: string
): Promise<{ ok: true; ticket: UploadTicket } | { ok: false; reason: string }> {
  const { data, error } = await admin.storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) {
    return { ok: false, reason: error?.message ?? "مقدرناش نجهّز رابط الرفع." };
  }
  return {
    ok: true,
    ticket: { path: data.path ?? path, signedUrl: data.signedUrl, token: data.token },
  };
}

export interface StoredObject {
  bytes: Buffer;
  size: number;
  contentType: string | null;
}

/**
 * بيقرا كائن من التخزين ويتحقق من حجمه قبل ما يتحمّل في الذاكرة.
 * بيرجّع سببًا واضحًا بدل ما يرمي استثناء، عشان الراوت يردّ رسالة للطالب.
 */
export async function readStoredObject(
  admin: SupabaseClient,
  bucket: string,
  path: string,
  maxBytes: number
): Promise<{ ok: true; object: StoredObject } | { ok: false; reason: string; status: number }> {
  const { data: info, error: infoError } = await admin.storage.from(bucket).list(
    path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "",
    { search: path.slice(path.lastIndexOf("/") + 1), limit: 1 }
  );
  if (infoError) {
    return { ok: false, reason: "مقدرناش نقرا الملف المرفوع.", status: 500 };
  }
  const meta = (info ?? []).find((entry) => entry.name === path.slice(path.lastIndexOf("/") + 1));
  if (!meta) {
    return { ok: false, reason: "الملف مش موجود في التخزين. جرّب ترفعه تاني.", status: 404 };
  }
  const declared = (meta as { metadata?: { size?: number } }).metadata?.size ?? null;
  if (typeof declared === "number" && declared > maxBytes) {
    return { ok: false, reason: "الملف أكبر من الحد المسموح. صغّره وجرّب تاني.", status: 413 };
  }

  const { data, error } = await admin.storage.from(bucket).download(path);
  if (error || !data) {
    return { ok: false, reason: "مقدرناش نقرا الملف المرفوع.", status: 500 };
  }
  const bytes = Buffer.from(await data.arrayBuffer());
  // الحجم المقروء هو الحكم، مش الحجم المعلن: المعلن بييجي من العميل.
  if (bytes.byteLength > maxBytes) {
    return { ok: false, reason: "الملف أكبر من الحد المسموح. صغّره وجرّب تاني.", status: 413 };
  }
  return {
    ok: true,
    object: { bytes, size: bytes.byteLength, contentType: data.type ?? null },
  };
}

/** بيشيل كائن اترفع ومااتستخدمش (ملف مكرر، أو صف اترفض). */
export async function discardStoredObject(
  admin: SupabaseClient,
  bucket: string,
  path: string
): Promise<void> {
  await admin.storage.from(bucket).remove([path]);
}

/** فحص التوقيع الفعلي للملف، مش الامتداد ولا النوع المعلن. */
export function looksLikePdf(bytes: Buffer): boolean {
  return bytes.subarray(0, 5).toString("latin1") === "%PDF-";
}

/**
 * المسار المسموح لطالب: كل ملفات الطالب تحت مجلده هو، وأي مسار برّه مجلده
 * بيترفض قبل ما يتقرا. ده اللي بيمنع طالب يقرا ملف طالب تاني بمسار مخمّن.
 */
export function pathBelongsToUser(path: string, userId: string): boolean {
  if (!path || path.includes("..")) return false;
  return path.startsWith(`${userId}/`);
}

export { TICKET_TTL_SECONDS };
