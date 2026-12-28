import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth, type AuthContext } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp-link";

export const runtime = "nodejs";

/**
 * واتساب المدرس — رقمه الخاص (الطريقة 1 المعتمدة 2026-12-24).
 *
 * المدرس نفسه (صاحب الحساب فقط، مش المساعدين) يكتب رقمه ويربطه بحسابه.
 * المنصة لا ترسل من الرقم ده أبدًا: مفيش إرسال تلقائي ولا جلسة QR.
 * الإرسال روابط wa.me تفتح واتساب المدرس على محادثة ولي الأمر وهو يضغط إرسال.
 *
 * العزل: كل عملية مقيّدة بـ teacher_id الخاص بصاحب الجلسة، والجدول
 * (هجرة 056) مقفول بـ RLS عن anon/authenticated، فلا مدرس آخر يقرأ الرقم
 * ولا يستخدمه. رقم دعم/تفعيل المنصة منفصل تمامًا ولا يمر من هنا.
 *
 * لو هجرة 056 لسه ما اتطبقتش في الإنتاج، الرد بيكون available:false
 * والواجهة تعرض حالة صادقة «يتفعل بعد تحديث قاعدة البيانات» من غير ما تقع.
 */

const TABLE = "teacher_whatsapp_settings";
const PENDING_MESSAGE = "يتفعل بعد تحديث قاعدة البيانات.";

const templateKeys = ["absence", "result", "report", "payment", "weakness"] as const;

const bodySchema = z.object({
  // رقم جديد للربط/التغيير، أو null لفك الربط. غيابه = ما تغيّرش الرقم.
  whatsapp_number: z.string().trim().max(24).nullable().optional(),
  welcome_message: z.string().trim().max(1000).nullable().optional(),
  // كل قالب اختياري لوحده: حفظ قالب واحد ما يطلبش الخمسة (record بمفاتيح
  // enum في zod 4 شامل ويرفض الجزئي).
  message_templates: z
    .object(
      Object.fromEntries(
        templateKeys.map((key) => [key, z.string().trim().max(1000).optional()])
      ) as Record<(typeof templateKeys)[number], z.ZodOptional<z.ZodString>>
    )
    .optional(),
});

interface SettingsRow {
  whatsapp_number: string | null;
  linked_at: string | null;
  welcome_message: string | null;
  message_templates: Record<string, string> | null;
  updated_at: string | null;
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    (error.message ?? "").includes(TABLE)
  );
}

function shape(row: SettingsRow | null) {
  return {
    available: true as const,
    whatsappNumber: row?.whatsapp_number ?? null,
    linkedAt: row?.linked_at ?? null,
    welcomeMessage: row?.welcome_message ?? "",
    messageTemplates: row?.message_templates ?? {},
  };
}

async function authorizeOwner(): Promise<
  { auth: AuthContext; response: null } | { auth: null; response: Response }
> {
  try {
    const auth = await requireApiAuth("dashboard.view");
    if (auth.role !== "owner") {
      return {
        auth: null,
        response: Response.json(
          { error: "رقم واتساب المدرس بيتربط من حساب المدرس نفسه بس." },
          { status: 403 }
        ),
      };
    }
    return { auth, response: null };
  } catch (error) {
    const response =
      authErrorResponse(error) ??
      Response.json(
        { error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." },
        { status: 500 }
      );
    return { auth: null, response };
  }
}

async function readRow(teacherId: string) {
  const admin = createAdminClient();
  // الجدول جديد (هجرة 056) ومش في أنواع قاعدة البيانات المولّدة لسه.
  const result = await (admin.from(TABLE) as any)
    .select("whatsapp_number, linked_at, welcome_message, message_templates, updated_at")
    .eq("teacher_id", teacherId)
    .maybeSingle();
  return result as { data: SettingsRow | null; error: { code?: string; message?: string } | null };
}

export async function GET() {
  const { auth, response } = await authorizeOwner();
  if (!auth) return response;

  const { data, error } = await readRow(auth.teacherId);
  if (error) {
    if (isMissingTable(error)) {
      return Response.json({ available: false, message: PENDING_MESSAGE });
    }
    return Response.json({ error: "مقدرناش نقرأ إعدادات الواتساب. جرّب تاني." }, { status: 500 });
  }
  return Response.json(shape(data));
}

export async function POST(request: Request) {
  const { auth, response } = await authorizeOwner();
  if (!auth) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }

  const current = await readRow(auth.teacherId);
  if (current.error) {
    if (isMissingTable(current.error)) {
      return Response.json({ available: false, message: PENDING_MESSAGE }, { status: 503 });
    }
    return Response.json({ error: "مقدرناش نقرأ إعدادات الواتساب. جرّب تاني." }, { status: 500 });
  }

  const patch: Record<string, unknown> = {
    teacher_id: auth.teacherId,
    updated_at: new Date().toISOString(),
  };

  if (parsed.data.whatsapp_number !== undefined) {
    if (parsed.data.whatsapp_number === null || parsed.data.whatsapp_number === "") {
      // فك الربط: الرقم وتاريخه يتمسحوا، والقوالب ورسالة الترحيب تفضل.
      patch.whatsapp_number = null;
      patch.linked_at = null;
    } else {
      const normalized = normalizeWhatsAppNumber(parsed.data.whatsapp_number);
      if (!normalized) {
        return Response.json(
          { error: "اكتب رقم واتساب صحيح، زي 01012345678 أو بالصيغة الدولية." },
          { status: 400 }
        );
      }
      patch.whatsapp_number = normalized;
      // تاريخ الربط يتجدد بس لو الرقم اتغيّر فعلًا.
      patch.linked_at =
        current.data?.whatsapp_number === normalized && current.data?.linked_at
          ? current.data.linked_at
          : new Date().toISOString();
    }
  }
  if (parsed.data.welcome_message !== undefined) {
    patch.welcome_message = parsed.data.welcome_message || null;
  }
  if (parsed.data.message_templates !== undefined) {
    const cleaned: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.data.message_templates)) {
      if (value) cleaned[key] = value;
    }
    patch.message_templates = cleaned;
  }

  const admin = createAdminClient();
  const { data, error } = await (admin.from(TABLE) as any)
    .upsert(patch, { onConflict: "teacher_id" })
    .select("whatsapp_number, linked_at, welcome_message, message_templates, updated_at")
    .single();

  if (error) {
    if (isMissingTable(error)) {
      return Response.json({ available: false, message: PENDING_MESSAGE }, { status: 503 });
    }
    return Response.json({ error: "مقدرناش نحفظ. جرّب تاني." }, { status: 500 });
  }
  return Response.json(shape(data as SettingsRow));
}
