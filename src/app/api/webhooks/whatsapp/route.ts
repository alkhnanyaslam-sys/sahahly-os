import { contestDb } from "@/lib/contest/db";
import crypto from "node:crypto";
import { codeMatches } from "@/lib/contest/otp";
import {
  metaConfig,
  parseInboundMessages,
  parseStatusEvents,
  verifyWebhookSignature,
} from "@/lib/contest/whatsapp-meta";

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
  const expected = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? process.env.WHATSAPP_VERIFY_TOKEN ?? "").trim();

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

    const { error: insertError } = await db.from("contest_whatsapp_events").insert({
        wamid,
        event_type: eventType,
        recipient: event.recipient ? event.recipient.slice(0, 30) : null,
        error_code: event.errorCode ? event.errorCode.slice(0, 40) : null,
        occurred_at: occurredAt,
        payload: event as unknown as Record<string, unknown>,
      });

    if (insertError) {
      // 23505 = إعادة إرسال لنفس الحدث: الأثر اتعمل خلاص، ما يتكررش.
      if (insertError.code !== "23505") console.error("[contest] webhook insert failed:", insertError.message);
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

  // الرسائل الواردة: الطالب هو اللي بيبعت الكود، مفيش رسالة مُبادَرة مننا.
  // كل خطوة بتتسجل في contest_whatsapp_events بمفتاح فريد، فإعادة إرسال Meta
  // لنفس الحدث ما بتكررش الأثر. أي رسالة مش كود بتتعامل بأمان ونرد 200.
  const inbound = parseInboundMessages(payload);
  for (const message of inbound) {
    const digits = message.from.replace(/\D/g, "");
    const tail = digits.slice(-10);
    const wamid = message.messageId.slice(0, 200);
    const code = message.text ? (message.text.match(/\d{4,8}/)?.[0] ?? null) : null;

    // مطالبة بالرسالة قبل أي أثر: إعادة إرسال Meta لنفس wamid كانت
    // بتزود محاولات OTP وبتعيد التحقق. المكرر بيقف هنا.
    const { error: claimError } = await db.from("contest_whatsapp_events").insert({
      wamid, event_type: "inbound_received", recipient: digits.slice(0, 30) || null,
      payload: { from: digits, type: message.type },
    });
    if (claimError) continue;

    const record = async (eventType: string) => {
      await db.from("contest_whatsapp_events").upsert(
        {
          wamid,
          event_type: eventType,
          recipient: digits.slice(0, 30) || null,
          payload: { from: digits, type: message.type },
        },
        { onConflict: "wamid,event_type", ignoreDuplicates: true }
      );
    };

    if (!tail) {
      await record("inbound_no_sender");
      continue;
    }
    if (!code) {
      await record("inbound_no_code");
      continue;
    }

    const { data: participants } = await db
      .from<{ id: string; whatsapp_verified_at: string | null }>("contest_participants")
      .select("id, whatsapp_verified_at")
      .like("whatsapp_number", `%${tail}`)
      .limit(3);

    const participant = participants?.[0];
    if (!participant) {
      await record("inbound_unknown_number");
      continue;
    }
    if (participant.whatsapp_verified_at) {
      await record("inbound_already_verified");
      continue;
    }

    const { data: challenges } = await db
      .from<{
        id: string;
        code_hash: string;
        expires_at: string;
        attempts: number;
        max_attempts: number;
      }>("contest_otp_challenges")
      .select("id, code_hash, expires_at, attempts, max_attempts")
      .eq("participant_id", participant.id)
      .is("consumed_at", null)
      .order("created_at", { ascending: false })
      .limit(1);

    const challenge = challenges?.[0];
    if (!challenge) {
      await record("inbound_no_challenge");
      continue;
    }
    if (Date.parse(challenge.expires_at) <= Date.now()) {
      await record("inbound_expired");
      continue;
    }
    if (challenge.attempts >= challenge.max_attempts) {
      await record("inbound_exhausted");
      continue;
    }

    if (!codeMatches(participant.id, code, challenge.code_hash)) {
      await db
        .from("contest_otp_challenges")
        .update({ attempts: challenge.attempts + 1 })
        .eq("id", challenge.id);
      await record("inbound_bad_code");
      continue;
    }

    const now = new Date().toISOString();
    await db.from("contest_otp_challenges").update({ consumed_at: now }).eq("id", challenge.id);
    await db
      .from("contest_participants")
      // التحقق يثبت ملكية الرقم بس. الحالة "active" بابها الموافقة من شاشة الأدمن
      // وحدها، ومش بتتكتب من مسار التحقق — وإلا أي حد يعرف كود يتخطى الموافقة.
      .update({ whatsapp_verified_at: now, updated_at: now })
      .eq("id", participant.id);
    await record("inbound_verified");
  }

  // Meta بيعيد المحاولة لو ما ردّناش 200، فبنرد 200 بعد ما نسجل.
  return Response.json({ received: events.length, messages: inbound.length });
}
