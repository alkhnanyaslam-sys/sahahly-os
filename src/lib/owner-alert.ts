import { escapeHtml } from "@/lib/escape-html";
import { sendMail, mailerConfigured } from "@/lib/mailer";
import { OWNER_EMAIL } from "@/lib/owner-email";
import { allowRequest } from "@/lib/rate-limit";

/**
 * تنبيه بريدي للمالك — نفس آلية alertOwner اللي كانت محلية في
 * cron/backup، اتنقلت هنا عشان تتشارك (بند أمن ٨).
 * فشل البريد نفسه ما بيخبيش الفشل الأصلي ولا بيوقف الطلب.
 */
export async function alertOwner(subject: string, text: string) {
  if (!mailerConfigured()) return;
  try {
    await sendMail({
      to: OWNER_EMAIL,
      subject,
      text,
      // نص التنبيه ممكن فيه رسائل خارجية: يتهرب الأول، وبعدين فواصل الأسطر بس تبقى <br/>.
      html: `<div dir="rtl" style="font-family:system-ui">${escapeHtml(text).replace(/\n/g, "<br/>")}</div>`,
    });
  } catch {
    // الإيميل نفسه فشل — مش بنخبي الفشل الأصلي بسببه.
  }
}

/**
 * تنبيه مخنوق بمعدل (throttle) عبر عدّاد قاعدة البيانات الدائم،
 * فالإغراق ما يعديش حتى مع تدوير عناوين IP أو نسخ خادم متعددة:
 * تنبيه واحد كحد أقصى في النافذة لكل مفتاح. الـbucket مسجل
 * fail-closed في rate-limit-policy: عطل العدّاد = مفيش بريد،
 * عشان عطل ما يتحولش لقصف بريدي على المالك وحرق حصة الإرسال.
 */
export async function alertOwnerThrottled(
  key: string,
  subject: string,
  text: string,
  windowSeconds = 3600
): Promise<boolean> {
  const allowed = await allowRequest(
    "owner-security-alert",
    key,
    windowSeconds,
    1
  );
  if (!allowed) return false;
  await alertOwner(subject, text);
  return true;
}
