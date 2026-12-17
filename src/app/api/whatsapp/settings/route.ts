import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { getGreenApiState, sendWhatsAppText } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 30;

const DEFAULT_API_URL = "https://api.green-api.com";

const saveSchema = z.object({
  id_instance: z
    .string()
    .trim()
    .regex(/^\d{4,20}$/, "رقم الـ Instance يتكون من أرقام فقط."),
  api_token: z.string().trim().max(200).optional(),
  api_url: z.string().trim().max(200).optional(),
  sender_phone: z.string().trim().max(20).optional(),
  daily_limit: z.number().int().min(1).max(5000).default(300),
  min_delay_seconds: z.number().int().min(0).max(60).default(4),
  is_enabled: z.boolean().default(true),
});

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("state") }),
  z.object({
    action: z.literal("test"),
    to: z.string().trim().min(8).max(20),
  }),
]);

function db(): SupabaseClient {
  return createAdminClient() as unknown as SupabaseClient;
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/** يقبل HTTPS ودومين Green API فقط (حماية من توجيه الطلبات لعناوين أخرى). */
function validateApiUrl(value: string | undefined): string | null {
  if (!value) return DEFAULT_API_URL;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const allowed =
      host === "green-api.com" ||
      host.endsWith(".green-api.com") ||
      host === "greenapi.com" ||
      host.endsWith(".greenapi.com");
    if (url.protocol !== "https:" || !allowed) return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

async function authorize() {
  try {
    return { auth: await requireApiAuth("billing.manage"), response: null };
  } catch (error) {
    const response =
      authErrorResponse(error) ??
      Response.json({ error: "تعذر التحقق من الهوية." }, { status: 500 });
    return { auth: null, response };
  }
}

interface StoredSettings {
  provider: string;
  is_enabled: boolean;
  sender_phone: string | null;
  green_id_instance: string | null;
  green_api_token: string | null;
  green_api_url: string | null;
  daily_limit: number | null;
  min_delay_seconds: number | null;
}

async function loadStored(teacherId: string): Promise<StoredSettings | null> {
  const { data } = await db()
    .from("teacher_whatsapp_settings")
    .select(
      "provider, is_enabled, sender_phone, green_id_instance, green_api_token, green_api_url, daily_limit, min_delay_seconds"
    )
    .eq("teacher_id", teacherId)
    .maybeSingle();
  return (data as StoredSettings | null) ?? null;
}

export async function GET() {
  const { auth, response } = await authorize();
  if (!auth) return response;

  const stored = await loadStored(auth.teacherId);
  const configured = Boolean(
    stored?.green_id_instance && stored?.green_api_token
  );

  return Response.json(
    {
      configured,
      is_enabled: Boolean(stored?.is_enabled && stored.provider === "green_api"),
      id_instance_hint: stored?.green_id_instance
        ? `••••${stored.green_id_instance.slice(-4)}`
        : null,
      sender_phone: stored?.sender_phone ?? null,
      api_url: stored?.green_api_url ?? DEFAULT_API_URL,
      daily_limit: stored?.daily_limit ?? 300,
      min_delay_seconds: stored?.min_delay_seconds ?? 4,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "طلب غير مسموح." }, { status: 403 });
  }
  const { auth, response } = await authorize();
  if (!auth) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 });
  }

  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "البيانات غير صالحة." },
      { status: 400 }
    );
  }
  const input = parsed.data;

  const apiUrl = validateApiUrl(input.api_url);
  if (!apiUrl) {
    return Response.json(
      { error: "رابط الـ API غير صالح. استخدم الرابط الظاهر في لوحة Green API." },
      { status: 400 }
    );
  }

  const stored = await loadStored(auth.teacherId);
  const token = input.api_token || stored?.green_api_token || "";
  if (!token) {
    return Response.json({ error: "أدخل التوكن (apiTokenInstance)." }, { status: 400 });
  }

  const { error } = await db()
    .from("teacher_whatsapp_settings")
    .upsert(
      {
        teacher_id: auth.teacherId,
        provider: "green_api",
        green_id_instance: input.id_instance,
        green_api_token: token,
        green_api_url: apiUrl,
        sender_phone: input.sender_phone || null,
        daily_limit: input.daily_limit,
        min_delay_seconds: input.min_delay_seconds,
        is_enabled: input.is_enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "teacher_id" }
    );

  if (error) {
    return Response.json({ error: "تعذر حفظ الإعدادات." }, { status: 500 });
  }

  return Response.json({ ok: true });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "طلب غير مسموح." }, { status: 403 });
  }
  const { auth, response } = await authorize();
  if (!auth) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "البيانات غير صالحة." }, { status: 400 });
  }

  const stored = await loadStored(auth.teacherId);
  if (!stored?.green_id_instance || !stored.green_api_token) {
    return Response.json({ error: "احفظ بيانات الربط أولًا." }, { status: 400 });
  }

  if (parsed.data.action === "state") {
    const result = await getGreenApiState({
      idInstance: stored.green_id_instance,
      token: stored.green_api_token,
      apiUrl: stored.green_api_url ?? undefined,
    });
    if (!result.ok) {
      return Response.json(
        { error: result.error ?? "تعذر فحص الاتصال." },
        { status: 502 }
      );
    }
    return Response.json({
      ok: true,
      state: result.state,
      connected: result.state === "authorized",
    });
  }

  // test
  if (!stored.is_enabled || stored.provider !== "green_api") {
    return Response.json(
      { error: "فعّل الربط أولًا ثم أعد التجربة." },
      { status: 400 }
    );
  }

  const result = await sendWhatsAppText({
    to: parsed.data.to,
    message: "رسالة تجريبية من منصة NAZEMLY OS ✅ الربط يعمل بنجاح.",
    teacherId: auth.teacherId,
  });

  if (!result.ok) {
    return Response.json(
      { error: result.error ?? "فشل إرسال الرسالة التجريبية." },
      { status: 502 }
    );
  }
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "طلب غير مسموح." }, { status: 403 });
  }
  const { auth, response } = await authorize();
  if (!auth) return response;

  const { error } = await db()
    .from("teacher_whatsapp_settings")
    .delete()
    .eq("teacher_id", auth.teacherId);

  if (error) {
    return Response.json({ error: "تعذر فصل الربط." }, { status: 500 });
  }
  return Response.json({ ok: true });
      }
