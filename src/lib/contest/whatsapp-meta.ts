import crypto from "node:crypto";

/**
 * مزوّد Meta WhatsApp Cloud API: قناة رسمية، رسالة قالب معتمد، وتسليم مؤكد.
 *
 * ثلاث قواعد مكتوبة هنا لأنها اللي بتمنع الكذب على الطالب:
 * 1) الإرسال بيستخدم قالب authentication معتمد. مفيش نص حر، ومفيش أي رسالة
 *    تسويقية جوّه مسار التحقق.
 * 2) الرد 200 من Meta معناه «اتقبل»، مش «اتسلّم». التسليم بييجي من webhook
 *    بحالة delivered، وبنخزنه منفصل.
 * 3) أي webhook بيتحقق توقيعه بـ HMAC على الجسم الخام بمفتاح التطبيق قبل
 *    ما نقرا منه حاجة.
 *
 * المفاتيح كلها على السيرفر فقط، ولا واحد منها NEXT_PUBLIC.
 *
 * عن شكل الرسالة: الـ components في الطلب بتتحدد من تعريف القالب المعتمد.
 * الكود الحالي بيبعت body parameter واحد، وده صح لقالب authentication بلا
 * زرار. لو القالب المعتمد فيه زرار «انسخ الكود» أو one-tap، لازم يتضاف
 * component من نوع button، وإلا Meta بترفض الرسالة. أول خطوة لما الحساب
 * يتفتح: GET على تعريف القالب من Meta، وبناء الـ components من الرد بدل
 * التخمين.
 */

export interface MetaConfig {
  phoneNumberId: string;
  accessToken: string;
  templateName: string;
  templateLanguage: string;
  appSecret: string | null;
  apiVersion: string;
}

export function metaConfig(): MetaConfig | null {
  const phoneNumberId = (process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID ?? "").trim();
  const accessToken = (process.env.WHATSAPP_CLOUD_ACCESS_TOKEN ?? "").trim();
  const templateName = (process.env.WHATSAPP_OTP_TEMPLATE ?? "").trim();
  const templateLanguage = (process.env.WHATSAPP_OTP_TEMPLATE_LANG ?? "ar").trim();
  const appSecret = (process.env.WHATSAPP_APP_SECRET ?? "").trim() || null;
  const apiVersion = (process.env.WHATSAPP_API_VERSION ?? "v21.0").trim();

  if (!phoneNumberId || !accessToken || !templateName) return null;
  return { phoneNumberId, accessToken, templateName, templateLanguage, appSecret, apiVersion };
}

export interface MetaSendResult {
  ok: boolean;
  /** معرّف الرسالة عند Meta (wamid) — أساس مطابقة الـ webhook. */
  messageId?: string;
  error?: string;
  status: number;
}

/**
 * إرسال قالب تحقق. الرقم لازم يكون بصيغة دولية بأرقام فقط.
 * الكود بيتحط في متغيّر القالب، ومش بيتسجل في أي سجل نصي.
 */
export async function sendAuthenticationTemplate(args: {
  toPhone: string;
  code: string;
  config?: MetaConfig | null;
}): Promise<MetaSendResult> {
  const config = args.config ?? metaConfig();
  if (!config) {
    return { ok: false, status: 0, error: "meta_not_configured" };
  }

  const url = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`;
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: args.toPhone,
    type: "template",
    template: {
      name: config.templateName,
      language: { code: config.templateLanguage },
      components: [
        {
          type: "body",
          parameters: [{ type: "text", text: args.code }],
        },
      ],
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => null)) as
      | { messages?: Array<{ id?: string }>; error?: { message?: string; code?: number } }
      | null;

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: payload?.error?.message?.slice(0, 200) ?? `meta_http_${response.status}`,
      };
    }

    const messageId = payload?.messages?.[0]?.id;
    if (!messageId) {
      return { ok: false, status: response.status, error: "meta_no_message_id" };
    }
    return { ok: true, status: response.status, messageId };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message.slice(0, 200) : "meta_request_failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * التحقق من توقيع webhook: X-Hub-Signature-256 = "sha256=" + HMAC(app secret, body).
 * بيترجع false لو المفتاح مش مضبوط، لأن قبول بلا تحقق أسوأ من الرفض.
 */
export function verifyWebhookSignature(rawBody: string, header: string | null, secret: string | null): boolean {
  if (!secret || !header) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const provided = header.trim();
  if (provided.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  } catch {
    return false;
  }
}

export interface MetaStatusEvent {
  messageId: string;
  status: "sent" | "delivered" | "read" | "failed" | "deleted" | string;
  recipient: string | null;
  timestamp: string | null;
  errorCode: string | null;
}

/** استخراج أحداث الحالة من جسم الـ webhook، بلا افتراضات على الشكل. */
export function parseStatusEvents(payload: unknown): MetaStatusEvent[] {
  const events: MetaStatusEvent[] = [];
  const root = payload as { entry?: unknown } | null;
  const entries = Array.isArray(root?.entry) ? (root?.entry as unknown[]) : [];

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown })?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: unknown })?.value as
        | { statuses?: unknown }
        | undefined;
      const statuses = value?.statuses;
      if (!Array.isArray(statuses)) continue;
      for (const status of statuses) {
        const row = status as {
          id?: unknown;
          status?: unknown;
          recipient_id?: unknown;
          timestamp?: unknown;
          errors?: Array<{ code?: unknown }>;
        };
        if (typeof row.id !== "string" || typeof row.status !== "string") continue;
        events.push({
          messageId: row.id,
          status: row.status,
          recipient: typeof row.recipient_id === "string" ? row.recipient_id : null,
          timestamp: typeof row.timestamp === "string" ? row.timestamp : null,
          errorCode:
            Array.isArray(row.errors) && row.errors[0]?.code !== undefined
              ? String(row.errors[0].code)
              : null,
        });
      }
    }
  }

  return events;
}

export interface MetaInboundMessage {
  messageId: string;
  from: string;
  text: string | null;
  timestamp: string | null;
  type: string;
}

/**
 * استخراج الرسائل الواردة (الطالب بيبعت هو الأول) من جسم الـ webhook.
 *
 * الفلو مقصود: مفيش رسالة مُبادَرة مننا، فالطالب هو اللي بيبعت الكود على رقم
 * المسابقة. أي رسالة مش نص (صورة، صوت، ستيكر) بترجع بنص null وتتعامل بأمان
 * فوق — مش بنفترض إن كل اللي جاي كود.
 */
export function parseInboundMessages(payload: unknown): MetaInboundMessage[] {
  const out: MetaInboundMessage[] = [];
  const root = payload as { entry?: unknown } | null;
  const entries = Array.isArray(root?.entry) ? (root?.entry as unknown[]) : [];

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown })?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: unknown })?.value as
        | { messages?: unknown }
        | undefined;
      const messages = value?.messages;
      if (!Array.isArray(messages)) continue;
      for (const message of messages) {
        const row = message as {
          id?: unknown;
          from?: unknown;
          type?: unknown;
          timestamp?: unknown;
          text?: { body?: unknown };
        };
        if (typeof row.id !== "string" || typeof row.from !== "string") continue;
        const body =
          typeof row.text?.body === "string" ? row.text.body.slice(0, 500) : null;
        out.push({
          messageId: row.id,
          from: row.from,
          text: body,
          timestamp: typeof row.timestamp === "string" ? row.timestamp : null,
          type: typeof row.type === "string" ? row.type : "unknown",
        });
      }
    }
  }

  return out;
}
