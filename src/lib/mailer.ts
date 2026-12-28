import nodemailer from "nodemailer";
import {
  claimSlot,
  dailyLimit,
  MailQuotaExhaustedError,
  pacificDayKey,
  releaseSlot,
  saturateSlot,
} from "@/lib/mail-quota";

/**
 * إرسال البريد المعاملاتي (كود تأكيد البريد).
 * يدعم SMTP مباشرة (Gmail مثلًا)، أو Resend، أو Brevo — أول مزوّد مضبوط في
 * متغيرات البيئة هو اللي بيشتغل. لو مفيش مزوّد، بيرفض الإرسال بدل ما يعدي
 * بصمت، عشان مفيش حساب يفضل معلّق من غير ما يوصله كود.
 *
 * SMTP بحسابين (جيميل): جوجل بتقفل الإرسال عند ٥٠٠ مستلم في اليوم للحساب
 * الشخصي. بنعدّ في الداتابيز، ولما الأول يوصل حده بنكمّل على التاني لوحده،
 * ولما الاتنين يخلصوا بنرمي MailQuotaExhaustedError بالرسالة المفهومة.
 * إضافة الحساب التاني = متغيرين بيئة (SMTP_USER_2 / SMTP_PASS_2) وصفر كود.
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SmtpAccount {
  /** بريد الحساب اللي بيسجل الدخول — مفتاح العدّاد، مش ترتيبه. */
  key: string;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  limit: number;
}

/**
 * الحسابات المضبوطة، بالترتيب: الأول ثم التاني لو موجود.
 * كل حساب مستقل: لو التاني مش مضبوط، الأول شغال لوحده عادي.
 */
export function smtpAccounts(): SmtpAccount[] {
  const host = process.env.SMTP_HOST;
  if (!host) return [];

  const basePort = Number(process.env.SMTP_PORT ?? 465);
  const baseLimit = dailyLimit(process.env.MAIL_DAILY_LIMIT);
  const accounts: SmtpAccount[] = [];

  const user = process.env.SMTP_USER;
  if (user) {
    accounts.push({
      key: user.trim().toLowerCase(),
      host,
      port: basePort,
      secure: basePort === 465,
      user,
      pass: process.env.SMTP_PASS ?? "",
      from: process.env.MAIL_FROM || user,
      limit: baseLimit,
    });
  }

  const user2 = process.env.SMTP_USER_2;
  if (user2) {
    const host2 = process.env.SMTP_HOST_2 || host;
    const port2 = Number(process.env.SMTP_PORT_2 ?? basePort);
    accounts.push({
      key: user2.trim().toLowerCase(),
      host: host2,
      port: port2,
      secure: port2 === 465,
      user: user2,
      pass: process.env.SMTP_PASS_2 ?? "",
      // جوجل بتعيد كتابة المرسل ليكون الحساب نفسه، فبنستخدمه افتراضيًا.
      from: process.env.MAIL_FROM_2 || user2,
      limit: dailyLimit(process.env.MAIL_DAILY_LIMIT_2 ?? process.env.MAIL_DAILY_LIMIT),
    });
  }

  return accounts;
}

export function mailerConfigured(): boolean {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER || process.env.SMTP_USER_2;
  return Boolean(
    from &&
      (process.env.SMTP_HOST || process.env.RESEND_API_KEY || process.env.BREVO_API_KEY)
  );
}

/** عدد المستلمين في الرسالة الواحدة — جوجل بتعدّ المستلمين مش الرسايل. */
function countRecipients(to: string): number {
  const parts = to
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter(Boolean);
  return Math.max(parts.length, 1);
}

/**
 * هل الرفض ده «حد اليوم خلص» تحديدًا؟
 *
 * نص جوجل الرسمي (Gmail SMTP errors and codes):
 *   "550 5.4.5 Daily user sending limit exceeded. For more information on Gmail
 *    sending limits, go to Gmail sending limits."
 * وبييجي كمان بصيغة أقدم: "550 5.4.5 Daily user sending quota exceeded. … - gsmtp".
 *
 * أي رفض تاني (مصادقة، مستلم مش موجود، ٤٢١ مؤقت) مش حد يومي، وبيطلع زي ما هو.
 */
export function isDailyLimitError(err: unknown): boolean {
  const e = err as {
    responseCode?: unknown;
    response?: unknown;
    message?: unknown;
    code?: unknown;
  };
  const text = [e?.response, e?.message, e?.code]
    .filter((part): part is string => typeof part === "string")
    .join(" ")
    .toLowerCase();
  if (!text) return false;

  const dailyWords = /(daily|per day|today)/.test(text);
  const quotaWords = /(sending limit|sending quota|sending cap|limit exceeded|quota exceeded|limit reached)/.test(
    text
  );
  const enhanced = /5\.4\.5/.test(text) || /5\.7\.1/.test(text);

  if (enhanced && quotaWords) return true;
  if (dailyWords && quotaWords) return true;

  const status = typeof e?.responseCode === "number" ? e.responseCode : Number(e?.responseCode);
  if (status === 550 || status === 552 || status === 554) {
    return /sending (limit|quota)|daily user|daily sending/.test(text);
  }
  return false;
}

async function sendViaSmtp(mail: Mail): Promise<void> {
  const accounts = smtpAccounts();
  if (!accounts.length) throw new Error("MAIL_NOT_CONFIGURED");

  const day = pacificDayKey();
  const recipients = countRecipients(mail.to);
  let quotaReached = false;

  for (const account of accounts) {
    // الحجز قبل الإرسال. لو العدّاد نفسه واقع، بنكمّل (fail-open).
    const claim = await claimSlot(day, account.key, account.limit, recipients);
    if (claim === "full") {
      quotaReached = true;
      continue;
    }

    const transport = nodemailer.createTransport({
      host: account.host,
      port: account.port,
      secure: account.secure,
      auth: { user: account.user, pass: account.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });

    try {
      await transport.sendMail({
        from: account.from,
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });
      return;
    } catch (err) {
      if (claim === "ok") await releaseSlot(day, account.key, recipients);

      if (isDailyLimitError(err)) {
        // جوجل رفضت لأن الحد خلص فعلًا: نقفل عدّاد الحساب النهاردة ونجرّب اللي بعده.
        await saturateSlot(day, account.key, account.limit);
        console.warn(`[mailer] ${account.key}: الحد اليومي خلص — بنحوّل على الحساب اللي بعده.`);
        quotaReached = true;
        continue;
      }

      // فشل تاني (شبكة، مصادقة، مستلم): مفيش فايدة نبعتها من حساب تاني بنفس الشكل.
      throw err;
    } finally {
      transport.close();
    }
  }

  if (quotaReached) throw new MailQuotaExhaustedError();
  throw new Error("MAIL_SEND_FAILED");
}

export async function sendMail(mail: Mail): Promise<void> {
  // جوجل بتعيد كتابة المرسل ليكون نفس الحساب اللي بيسجل الدخول، فبنستخدمه افتراضيًا.
  const from = process.env.MAIL_FROM || process.env.SMTP_USER || process.env.SMTP_USER_2;
  if (!from) throw new Error("MAIL_FROM مش مضبوط.");

  if (process.env.SMTP_HOST) {
    await sendViaSmtp(mail);
    return;
  }

  if (process.env.RESEND_API_KEY) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new Error(`RESEND_${response.status}`);
    }
    return;
  }

  if (process.env.BREVO_API_KEY) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": process.env.BREVO_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: { email: from, name: "نظملي" },
        to: [{ email: mail.to }],
        subject: mail.subject,
        textContent: mail.text,
        htmlContent: mail.html,
      }),
    });
    if (!response.ok) {
      throw new Error(`BREVO_${response.status}`);
    }
    return;
  }

  throw new Error("MAIL_NOT_CONFIGURED");
}
