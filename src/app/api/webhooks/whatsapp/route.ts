import { contestDb } from "@/lib/contest/db";
import crypto from "node:crypto";
import { metaConfig, parseStatusEvents, verifyWebhookSignature } from "@/lib/contest/whatsapp-meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * webhook واتساب من Meta.
 *
 * GET: تحقق الاشتراك (hub.challenge) بتوكن تحقق منفصل.
 * POST: التوقيع بيتفحص على الجسم الخام قبل أي قراءة. بعدها بنسجّل كل حدث
 * بمفتاح فريد (wamid + نوع الحدث)، فإعادة إرسال Meta لنفس الحدث ما بتكررش
 * الأثر. التسليم بيحدّث حالة التحدي، والفشل بيتسجل بسببه.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? "").trim();

  // المقارنة بوقت ثابت: توكن التحقق سرّ زي أي سرّ.
  const tokenMatches = (() => {
    if (!expected || !token) return false;
    const a = Buffer.from(token);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  })();

  // challenge بيترجع كما هو لأن Meta هي اللي كتبته، والرد text/plain
  // فمفيش تفسير له في المتصفح. الحد الأقصى بيمنع رد ضخم.
  if (mode === "subscribe" && tokenMatches && challenge && challenge.length <= 256) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const config = metaConfig();
  const raw = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  if (!verifyWebhookSignature(raw, signature, config?.appSecret ?? null)) {
    // الرفض الصامت مقصود: ما بنشرحش للمهاجم ليه فشل التوقيع.
    return new Response("invalid signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("bad payload", { status: 400 });
  }

  const events = parseStatusEvents(payload);
  const db = contestDb();

  for (const event of events) {
    // كل حقل جاي من برّه بيتقص قبل ما يتكتب: قيد في القاعدة بيفشل على نص
    // طويل، والفشل هنا معناه حدث ضايع وMeta بتعيد المحاولة بلا نهاية.
    const wamid = event.messageId.slice(0, 200);
    const eventType = event.status.slice(0, 40);
    if (wamid.length < 5 || eventType.length < 2) continue;

    const occurredAt = (() => {
      const seconds = Number(event.timestamp);
      if (!Number.isFinite(seconds) || seconds <= 0) return null;
      const date = new Date(seconds * 1000);
      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    })();

    const { error: insertError } = await db.from("contest_whatsapp_events").upsert(
      {
        wamid,
        event_type: eventType,
        recipient: event.recipient ? event.recipient.slice(0, 30) : null,
        error_code: event.errorCode ? event.errorCode.slice(0, 40) : null,
        occurred_at: occurredAt,
        payload: event as unknown as Record<string, unknown>,
      },
      { onConflict: "wamid,event_type", ignoreDuplicates: true }
    );

    if (insertError) {
      console.error("[contest] webhook insert failed:", insertError.message);
      continue;
    }

    if (event.status === "delivered") {
      await db
        .from("contest_otp_challenges")
        .update({ provider_status: "delivered" })
        .eq("provider_message_id", event.messageId);
    } else if (event.status === "failed") {
      await db
        .from("contest_otp_challenges")
        .update({ provider_status: "failed" })
        .eq("provider_message_id", event.messageId);
    }
  }

  // Meta بيعيد المحاولة لو ما ردّناش 200، فبنرد 200 بعد ما نسجل.
  return Response.json({ received: events.length });
}
