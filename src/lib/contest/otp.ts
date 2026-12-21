import crypto from "node:crypto";
import { mailerConfigured, sendMail } from "../mailer";
import { metaConfig, sendAuthenticationTemplate } from "./whatsapp-meta";

/**
 * كود التحقق على واتساب: توليد، تخزين مُهشَّر، ومزوّد قابل للتبديل.
 *
 * المزوّد لسه ما اتختارش، فالمزوّد الافتراضي بيرجّع pending بصراحة: الطلب
 * اتسجل، والكود اتحفظ مُهشَّر، ومحاولة الإرسال ما حصلتش. الشاشة بتقول
 * «مستني مزوّد» مش «اتبعت». لما المزوّد يتوصل، بيتغيّر في مكان واحد.
 */

export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;

export function generateOtpCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

function otpSecret(): string {
  const secret = process.env.INTERNAL_API_SECRET ?? "";
  if (secret.length < 32) {
    throw new Error("INTERNAL_API_SECRET غير مضبوط أو قصير: الكود ما ينفعش يتخزن بلا سرّ.");
  }
  return secret;
}

/** HMAC على (المشارك + الكود). مفيش تخزين للكود نفسه في أي مكان. */
export function hashCode(participantId: string, code: string): string {
  return crypto
    .createHmac("sha256", otpSecret())
    .update(`${participantId}:${code}`)
    .digest("hex");
}

export function codeMatches(participantId: string, code: string, storedHash: string): boolean {
  const expected = Buffer.from(hashCode(participantId, code), "hex");
  const actual = Buffer.from(storedHash, "hex");
  if (expected.length !== actual.length || expected.length === 0) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export type OtpDeliveryStatus = "sent" | "pending" | "failed";

export interface OtpSendResult {
  status: OtpDeliveryStatus;
  provider: string;
  messageId?: string;
  /** جملة قصوى للطالب/السجل، مش نص مزوّد خام. */
  detail?: string;
}

export interface OtpProvider {
  id: string;
  configured: boolean;
  send(toPhone: string, code: string): Promise<OtpSendResult>;
}

/**
 * المزوّد غير المتصل. بيسجّل الحقيقة: الطلب اتحفظ، الإرسال ما حصلش.
 * ده مش بديل عن التكامل، ده إعلان عن غيابه.
 */
const unconfiguredProvider: OtpProvider = {
  id: "unconfigured",
  configured: false,
  async send() {
    return {
      status: "pending",
      provider: "unconfigured",
      detail: "مفيش مزوّد واتساب متصل. الكود اتحفظ، والإرسال لسه ما حصلش.",
    };
  },
};

/**
 * اختيار المزوّد. القيم المتوقعة: meta_cloud | ultramsg | green_api.
 * أي مزوّد بيترجع غير متصل لغاية ما تتحط مفاتيحه فعلًا، لأن الادعاء أخطر
 * من الغياب.
 */
export function resolveOtpProvider(): OtpProvider {
  const requested = (process.env.WHATSAPP_PROVIDER ?? "").trim().toLowerCase();

  if (requested === "cloud_api" || requested === "meta_cloud") {
    const config = metaConfig();
    if (config) {
      return {
        id: "meta_cloud",
        configured: true,
        async send(toPhone: string, code: string) {
          const result = await sendAuthenticationTemplate({ toPhone, code, config });
          if (result.ok && result.messageId) {
            // «sent» هنا معناها: Meta قبلت الطلب وطلعت معرّف رسالة.
            // «delivered» بتيجي من الـ webhook، ومش بنقولها قبل كده.
            return {
              status: "sent",
              provider: "meta_cloud",
              messageId: result.messageId,
              detail: "اتقبلت عند Meta، والتسليم بيتأكد من الـ webhook.",
            };
          }
          return {
            status: "failed",
            provider: "meta_cloud",
            detail: result.error ?? "فشل إرسال عند Meta.",
          };
        },
      };
    }
    // مفاتيح ناقصة: بنقول الحقيقة بدل ما ندّعي إرسالًا.
    return {
      id: "meta_cloud",
      configured: false,
      async send() {
        return {
          status: "pending",
          provider: "meta_cloud",
          detail: "إعدادات Meta ناقصة: رقم المرسل أو التوكن أو اسم القالب.",
        };
      },
    };
  }

  if (requested === "ultramsg") {
    const hasCreds = Boolean(process.env.ULTRAMSG_INSTANCE_ID && process.env.ULTRAMSG_TOKEN);
    if (hasCreds) {
      return {
        id: "ultramsg",
        configured: false,
        async send() {
          return {
            status: "pending",
            provider: "ultramsg",
            detail: "مفاتيح UltraMsg موجودة، والتكامل لسه مش متوصل في الكود.",
          };
        },
      };
    }
  }

  return unconfiguredProvider;
}

export async function deliverOtp(toPhone: string, code: string): Promise<OtpSendResult> {
  const provider = resolveOtpProvider();
  try {
    return await provider.send(toPhone, code);
  } catch (error) {
    return {
      status: "failed",
      provider: provider.id,
      detail: error instanceof Error ? error.message.slice(0, 200) : "فشل إرسال غير معروف.",
    };
  }
}

/**
 * قناة التحقق. الاتنين بيستخدموا نفس التحدي ونفس الـHMAC ونفس حدود
 * المحاولات، والفرق في وسيلة التوصيل بس.
 */
export type OtpChannel = "email" | "whatsapp";

/** البريد متاح لما يكون فيه مزوّد مضبوط فعلًا — نفس شرط المنصة. */
export function emailOtpConfigured(): boolean {
  return mailerConfigured();
}

/**
 * قناة «الطالب يبعت الأول» متاحة لما يكون رقم المسابقة متظبط. من غير رقم،
 * مفيش لينك wa.me يتعرض، فبنقولها للشاشة بدل ما نرسم زرار مكسور.
 */
export function whatsappLinkConfigured(): boolean {
  return (process.env.WHATSAPP_CONTEST_NUMBER ?? "").replace(/\D/g, "").length >= 8;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * كود التحقق على البريد.
 *
 * «sent» هنا معناها إن مزوّد البريد قبل الرسالة فعلًا. لو المزوّد مش مضبوط
 * أو رفض، بنرجّع failed بسبب مقروء، مش «اتبعت» كذابة.
 */
export async function deliverEmailOtp(toEmail: string, code: string): Promise<OtpSendResult> {
  if (!mailerConfigured()) {
    return {
      status: "failed",
      provider: "mailer",
      detail: "مفيش مزوّد بريد مضبوط على السيرفر.",
    };
  }

  const minutes = Math.round(OTP_TTL_SECONDS / 60);
  const text = [
    `كود تأكيد بريدك في مسابقة نظملي: ${code}`,
    `الكود صالح ${minutes} دقايق، وبيشتغل مرة واحدة.`,
    "لو مش إنت اللي طلبت الكود، متعملهوش حاجة وكلّمنا.",
  ].join("\n");

  const html = [
    '<div dir="rtl" style="font-family:system-ui,Segoe UI,Tahoma,sans-serif;line-height:1.9">',
    "<p>كود تأكيد بريدك في مسابقة نظملي:</p>",
    `<p style="font-size:26px;font-weight:700;letter-spacing:6px;margin:12px 0">${escapeHtml(code)}</p>`,
    `<p>الكود صالح ${minutes} دقايق، وبيشتغل مرة واحدة.</p>`,
    "<p style=\"color:#64748b;font-size:13px\">لو مش إنت اللي طلبت الكود، متعملهوش حاجة وكلّمنا.</p>",
    "</div>",
  ].join("");

  try {
    await sendMail({
      to: toEmail,
      subject: "كود تأكيد بريدك — مسابقة نظملي",
      text,
      html,
    });
    return {
      status: "sent",
      provider: "mailer",
      detail: "اتبعت على بريدك.",
    };
  } catch (error) {
    return {
      status: "failed",
      provider: "mailer",
      detail: error instanceof Error ? error.message.slice(0, 200) : "فشل إرسال البريد.",
    };
  }
}
