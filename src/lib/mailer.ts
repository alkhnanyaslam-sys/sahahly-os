/**
 * إرسال البريد المعاملاتي (كود تأكيد البريد).
 * يدعم Resend أو Brevo عبر متغيرات البيئة، ولو مفيش مزوّد مضبوط بيرفض الإرسال
 * بدل ما يعدي بصمت — عشان مفيش حساب يفضل معلّق من غير ما يوصله كود.
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export function mailerConfigured(): boolean {
  return Boolean(
    process.env.MAIL_FROM &&
      (process.env.RESEND_API_KEY || process.env.BREVO_API_KEY)
  );
}

export async function sendMail(mail: Mail): Promise<void> {
  const from = process.env.MAIL_FROM;
  if (!from) throw new Error("MAIL_FROM مش مضبوط.");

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
