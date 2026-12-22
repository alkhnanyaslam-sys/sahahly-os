import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { allowRequest } from "@/lib/rate-limit";
import { BILLING_HEADERS, resolveBillingActor, sameOrigin } from "@/lib/billing-actor";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 15 * 1024 * 1024;
const BUCKET = "payment-proofs";

const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: "application/pdf", ext: "pdf", test: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: "image/png",
    ext: "png",
    test: (b) => b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
  },
  {
    mime: "image/webp",
    ext: "webp",
    test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  },
];

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: BILLING_HEADERS });
}

/**
 * إثبات تحويل اختياري لطلب تفعيل معلّق — بيساعد المالك يطابق الدفع اليدوي
 * اللي تم بره الموقع. الرفع ما بيفعّلش حاجة: الاعتماد من لوحة المالك بس.
 * النوع بيتحدد من توقيع الملف نفسه مش من الامتداد المعلن.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("الطلب ده مش مسموح من هنا.", 403);

  const actor = await resolveBillingActor();
  if (!actor) return fail("سجّل دخولك الأول.", 401);

  if (!(await allowRequest("billing-proof", actor.subjectId, 86_400, 10))) {
    return fail("عدد كبير من المحاولات. جرّب بكرة.", 429);
  }

  const form = await request.formData().catch(() => null);
  if (!form) return fail("الطلب مش مظبوط. جرّب تاني.", 400);
  const invoiceId = String(form.get("invoice_id") ?? "").trim();
  const file = form.get("file");
  if (!invoiceId) return fail("الطلب مش مظبوط. جرّب تاني.", 400);
  if (!(file instanceof File)) return fail("ارفع صورة إثبات التحويل أو ملف PDF.", 400);
  if (file.size > MAX_BYTES) return fail("الملف أكبر من 15 ميجابايت. صغّره وجرّب تاني.", 413);

  const admin = createAdminClient();
  // eslint-disable-next-line
  const invoices = admin.from("billing_invoices") as any;
  const { data: invoice } = await invoices
    .select("id, audience, subject_id, status, proof_path")
    .eq("id", invoiceId)
    .maybeSingle();

  if (!invoice) return fail("طلب التفعيل مش موجود.", 404);
  if (invoice.audience !== actor.audience || invoice.subject_id !== actor.subjectId) {
    return fail("الطلب ده مش لحسابك.", 403);
  }
  if (invoice.status !== "pending") {
    return fail("الطلب اتراجع بالفعل، مش محتاج إثبات جديد.", 409);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const signature = SIGNATURES.find((candidate) => candidate.test(buffer));
  if (!signature) return fail("الملف لازم يكون صورة (JPG أو PNG أو WebP) أو PDF.", 415);

  const path = `billing/${actor.audience}/${actor.subjectId}/${invoice.id}/${Date.now()}.${signature.ext}`;
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(path, buffer, { contentType: signature.mime, upsert: false });
  if (uploadError) return fail("مقدرناش نرفع الإثبات. جرّب تاني.", 500);

  const { data: updated, error: updateError } = await invoices
    .update({
      proof_path: path,
      proof_mime: signature.mime,
      proof_size: buffer.byteLength,
      proof_uploaded_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    await admin.storage.from(BUCKET).remove([path]);
    return fail(
      updateError ? "مقدرناش نحفظ الإثبات. جرّب تاني." : "الطلب اتراجع بالفعل، مش محتاج إثبات جديد.",
      updateError ? 500 : 409
    );
  }
  // القديم يتشال بس بعد ما الجديد اتحفظ على الطلب فعلًا.
  if (invoice.proof_path) await admin.storage.from(BUCKET).remove([invoice.proof_path]);

  return NextResponse.json({ ok: true, invoice_id: invoice.id }, { status: 201, headers: BILLING_HEADERS });
}
