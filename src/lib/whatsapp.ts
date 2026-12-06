import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { normalizeEgyptPhone } from "@/lib/utils";

export type WhatsAppProvider = "ultramsg" | "cloud_api" | "green_api";

export interface SendTextInput {
  /** رقم المستلم بأي صيغة (سيتم تنظيفه تلقائيًا). */
  to: string;
  message: string;
  /** إن وُجد يُستخدم رقم المدرس (Green API) إذا كان مفعّلًا. */
  teacherId?: string;
}

export interface SendDocumentInput {
  to: string;
  /** رابط مباشر قابل للتحميل (مثل signed URL من Supabase). */
  documentUrl: string;
  filename: string;
  caption?: string;
  teacherId?: string;
}

export interface SendResult {
  ok: boolean;
  provider: WhatsAppProvider;
  providerMessageId?: string;
  error?: string;
}

const MAX_WAIT_MS = 8000;

function platformProvider(): "ultramsg" | "cloud_api" {
  return process.env.WHATSAPP_PROVIDER === "cloud_api" ? "cloud_api" : "ultramsg";
}

function failure(provider: WhatsAppProvider, error: string): SendResult {
  return { ok: false, provider, error };
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const data: unknown = await response.json();
    return typeof data === "object" && data !== null
      ? (data as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** رقم دولي بدون + : المصري يُنظَّف، وغيره يُقبل إن كان 8-15 رقمًا. */
function toInternationalPhone(input: string): string | null {
  const egypt = normalizeEgyptPhone(input);
  if (egypt) return egypt;
  const digits = input.replace(/[^\d]/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/* ------------------------------------------------------------------ */
/* Green API (رقم المدرس الخاص)                                          */
/* ------------------------------------------------------------------ */

interface TeacherGreenSettings {
  idInstance: string;
  token: string;
  apiUrl: string;
  dailyLimit: number;
  minDelaySeconds: number;
}

function db(): SupabaseClient {
  return createAdminClient() as unknown as SupabaseClient;
}

async function loadTeacherGreenSettings(
  teacherId: string
): Promise<TeacherGreenSettings | null> {
  try {
    const { data, error } = await db()
      .from("teacher_whatsapp_settings")
      .select(
        "provider, is_enabled, green_id_instance, green_api_token, green_api_url, daily_limit, min_delay_seconds"
      )
      .eq("teacher_id", teacherId)
      .maybeSingle();

    if (error || !data) return null;
    if (!data.is_enabled || data.provider !== "green_api") return null;
    if (!data.green_id_instance || !data.green_api_token) return null;

    return {
      idInstance: String(data.green_id_instance),
      token: String(data.green_api_token),
      apiUrl: String(data.green_api_url || "https://api.green-api.com").replace(/\/+$/, ""),
      dailyLimit: Number(data.daily_limit ?? 300),
      minDelaySeconds: Number(data.min_delay_seconds ?? 4),
    };
  } catch {
    return null;
  }
}

/** يفرض الحد اليومي والفاصل الزمني. يعيد نص الخطأ أو null إن كان الإرسال مسموحًا. */
async function enforceThrottle(
  teacherId: string,
  settings: TeacherGreenSettings
): Promise<string | null> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { count } = await db()
      .from("whatsapp_logs")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", teacherId)
      .eq("status", "sent")
      .gte("sent_at", since);

    if ((count ?? 0) >= settings.dailyLimit) {
      return `وصلت للحد اليومي للرسائل (${settings.dailyLimit}). حاول لاحقًا.`;
    }

    if (settings.minDelaySeconds > 0) {
      const { data: last } = await db()
        .from("whatsapp_logs")
        .select("sent_at")
        .eq("teacher_id", teacherId)
        .eq("status", "sent")
        .order("sent_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (last?.sent_at) {
        const elapsed = Date.now() - new Date(String(last.sent_at)).getTime();
        const remaining = settings.minDelaySeconds * 1000 - elapsed;
        if (remaining > 0) await sleep(Math.min(remaining, MAX_WAIT_MS));
      }
    }
    return null;
  } catch {
    // فشل فحص الحد لا يجب أن يمنع الإرسال
    return null;
  }
}

async function greenApiPost(
  settings: TeacherGreenSettings,
  method: "sendMessage" | "sendFileByUrl",
  body: Record<string, unknown>
): Promise<SendResult> {
  const url = `${settings.apiUrl}/waInstance${settings.idInstance}/${method}/${settings.token}`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await readJson(response);

    if (!response.ok) {
      const reason =
        typeof data.message === "string"
          ? data.message
          : response.status === 466
            ? "تجاوزت حد الخطة المجانية في Green API."
            : `فشل الإرسال (${response.status}).`;
      return failure("green_api", reason);
    }

    return {
      ok: true,
      provider: "green_api",
      providerMessageId: data.idMessage !== undefined ? String(data.idMessage) : undefined,
    };
  } catch (error) {
    return failure(
      "green_api",
      error instanceof Error ? error.message : "خطأ غير معروف في الاتصال."
    );
  }
}

/**
 * يفحص حالة اتصال الـ instance: "authorized" تعني أن الرقم متصل.
 * يُستخدم في صفحة إعدادات المدرس.
 */
export async function getGreenApiState(params: {
  idInstance: string;
  token: string;
  apiUrl?: string;
}): Promise<{ ok: boolean; state?: string; error?: string }> {
  const apiUrl = (params.apiUrl || "https://api.green-api.com").replace(/\/+$/, "");
  try {
    const response = await fetch(
      `${apiUrl}/waInstance${params.idInstance}/getStateInstance/${params.token}`
    );
    const data = await readJson(response);
    if (!response.ok) {
      return { ok: false, error: `تعذر الفحص (${response.status}).` };
    }
    return {
      ok: true,
      state: typeof data.stateInstance === "string" ? data.stateInstance : "unknown",
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "خطأ في الاتصال.",
    };
  }
}

/* ------------------------------------------------------------------ */
/* UltraMsg (إعدادات المنصة)                                             */
/* ------------------------------------------------------------------ */

function ultraMsgConfig() {
  const instanceId = process.env.ULTRAMSG_INSTANCE_ID;
  const token = process.env.ULTRAMSG_TOKEN;
  if (!instanceId || !token) return null;
  return { instanceId, token };
}

async function ultraMsgPost(
  endpoint: "messages/chat" | "messages/document",
  fields: Record<string, string>
): Promise<SendResult> {
  const config = ultraMsgConfig();
  if (!config) {
    return failure("ultramsg", "إعدادات UltraMsg غير مكتملة.");
  }

  const body = new URLSearchParams({ token: config.token, ...fields });

  try {
    const response = await fetch(
      `https://api.ultramsg.com/${config.instanceId}/${endpoint}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      }
    );
    const data = await readJson(response);

    if (!response.ok || data.error || data.sent === "false") {
      const reason =
        typeof data.error === "string"
          ? data.error
          : `فشل الإرسال (${response.status}).`;
      return failure("ultramsg", reason);
    }

    return {
      ok: true,
      provider: "ultramsg",
      providerMessageId: data.id !== undefined ? String(data.id) : undefined,
    };
  } catch (error) {
    return failure(
      "ultramsg",
      error instanceof Error ? error.message : "خطأ غير معروف في الاتصال."
    );
  }
}

/* ------------------------------------------------------------------ */
/* WhatsApp Cloud API (Meta) - إعدادات المنصة                            */
/* ------------------------------------------------------------------ */

function cloudConfig() {
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN;
  if (!phoneNumberId || !accessToken) return null;
  return { phoneNumberId, accessToken };
}

async function cloudPost(payload: Record<string, unknown>): Promise<SendResult> {
  const config = cloudConfig();
  if (!config) {
    return failure("cloud_api", "إعدادات WhatsApp Cloud API غير مكتملة.");
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${config.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
      }
    );
    const data = await readJson(response);

    if (!response.ok) {
      const errorObj = data.error as { message?: string } | undefined;
      return failure(
        "cloud_api",
        errorObj?.message ?? `فشل الإرسال (${response.status}).`
      );
    }

    const messages = data.messages as Array<{ id?: string }> | undefined;
    return {
      ok: true,
      provider: "cloud_api",
      providerMessageId: messages?.[0]?.id,
    };
  } catch (error) {
    return failure(
      "cloud_api",
      error instanceof Error ? error.message : "خطأ غير معروف في الاتصال."
    );
  }
}

/* ------------------------------------------------------------------ */
/* الواجهة الموحدة                                                      */
/* ------------------------------------------------------------------ */

export async function sendWhatsAppText(input: SendTextInput): Promise<SendResult> {
  if (!input.message.trim()) {
    return failure(platformProvider(), "نص الرسالة فارغ.");
  }

  // 1) رقم المدرس الخاص (Green API)
  if (input.teacherId) {
    const green = await loadTeacherGreenSettings(input.teacherId);
    if (green) {
      const phone = toInternationalPhone(input.to);
      if (!phone) return failure("green_api", "رقم الهاتف غير صالح.");

      const blocked = await enforceThrottle(input.teacherId, green);
      if (blocked) return failure("green_api", blocked);

      return greenApiPost(green, "sendMessage", {
        chatId: `${phone}@c.us`,
        message: input.message,
      });
    }
  }

  // 2) إعدادات المنصة
  const provider = platformProvider();
  const phone = normalizeEgyptPhone(input.to);
  if (!phone) {
    return failure(provider, "رقم الهاتف غير صالح.");
  }

  if (provider === "cloud_api") {
    return cloudPost({
      to: phone,
      type: "text",
      text: { preview_url: false, body: input.message },
    });
  }

  return ultraMsgPost("messages/chat", {
    to: `+${phone}`,
    body: input.message,
  });
}

export async function sendWhatsAppDocument(
  input: SendDocumentInput
): Promise<SendResult> {
  if (input.teacherId) {
    const green = await loadTeacherGreenSettings(input.teacherId);
    if (green) {
      const phone = toInternationalPhone(input.to);
      if (!phone) return failure("green_api", "رقم الهاتف غير صالح.");

      const blocked = await enforceThrottle(input.teacherId, green);
      if (blocked) return failure("green_api", blocked);

      return greenApiPost(green, "sendFileByUrl", {
        chatId: `${phone}@c.us`,
        urlFile: input.documentUrl,
        fileName: input.filename,
        caption: input.caption ?? "",
      });
    }
  }

  const provider = platformProvider();
  const phone = normalizeEgyptPhone(input.to);
  if (!phone) {
    return failure(provider, "رقم الهاتف غير صالح.");
  }

  if (provider === "cloud_api") {
    return cloudPost({
      to: phone,
      type: "document",
      document: {
        link: input.documentUrl,
        filename: input.filename,
        ...(input.caption ? { caption: input.caption } : {}),
      },
    });
  }

  return ultraMsgPost("messages/document", {
    to: `+${phone}`,
    filename: input.filename,
    document: input.documentUrl,
    caption: input.caption ?? "",
  });
}

/* ------------------------------------------------------------------ */
/* قوالب الرسائل العربية                                                 */
/* ------------------------------------------------------------------ */

export function buildGradeReportMessage(params: {
  studentName: string;
  assessmentTitle: string;
  score: number;
  totalMarks: number;
  feedbackSummary?: string | null;
  teacherName: string;
}): string {
  const lines = [
    `السلام عليكم ورحمة الله،`,
    `نفيدكم بنتيجة الطالب/ة *${params.studentName}* في *${params.assessmentTitle}*:`,
    `الدرجة: *${params.score} من ${params.totalMarks}*`,
  ];
  if (params.feedbackSummary?.trim()) {
    lines.push(`ملاحظات: ${params.feedbackSummary.trim()}`);
  }
  lines.push(`مرفق ملف الإجابة بعد التصحيح.`, `أ/ ${params.teacherName}`);
  return lines.join("\n");
}

export function buildAttendanceMessage(params: {
  studentName: string;
  status: "present" | "late" | "makeup_session";
  sessionDate: string;
  teacherName: string;
}): string {
  const statusText =
    params.status === "late"
      ? "حضر متأخرًا"
      : params.status === "makeup_session"
        ? "حضر حصة تعويضية"
        : "حضر";
  return [
    `السلام عليكم ورحمة الله،`,
    `نفيدكم بأن الطالب/ة *${params.studentName}* ${statusText} حصة اليوم (${params.sessionDate}).`,
    `أ/ ${params.teacherName}`,
  ].join("\n");
}

export function buildPaymentReminderMessage(params: {
  studentName: string;
  monthLabel: string;
  remainingAmount?: number;
  teacherName: string;
}): string {
  const lines = [
    `السلام عليكم ورحمة الله،`,
    `تذكير بسداد اشتراك شهر *${params.monthLabel}* للطالب/ة *${params.studentName}*.`,
  ];
  if (params.remainingAmount && params.remainingAmount > 0) {
    lines.push(`المبلغ المتبقي: *${params.remainingAmount} جنيه*.`);
  }
  lines.push(`شكرًا لتعاونكم،`, `أ/ ${params.teacherName}`);
  return lines.join("\n");
      }
