import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { tail9 } from "@/lib/phones";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 15 * 1024 * 1024;
const DAILY_UPLOADS = 10;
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

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * رفع إثبات التحويل: صورة أو PDF. لا نثق بالنوع المُعلن ولا بالامتداد،
 * بل بتوقيع الملف نفسه. الرفع لا يجعل الاشتراك مدفوعًا: المدرس هو من يؤكد.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });
  }

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  if (!(await allowRequest("student-payment-proof", student.userId, 86_400, DAILY_UPLOADS))) {
    return Response.json({ error: "عدد كبير من المحاولات. جرّب بكرة." }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const paymentId = String(form.get("payment_id") ?? "").trim();
  const file = form.get("file");
  if (!paymentId) {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: "ارفع صورة إثبات التحويل أو ملف PDF." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "الملف أكبر من 15 ميجابايت. صغّره وجرّب تاني." }, { status: 413 });
  }

  const admin = createAdminClient();
  const { data: row } = await admin
    .from("payments")
    .select("id, teacher_id, student_id, portal_user_id, requested_at, settled_at, proof_path")
    .eq("id", paymentId)
    .maybeSingle<{
      id: string;
      teacher_id: string;
      student_id: string;
      portal_user_id: string | null;
      requested_at: string | null;
      settled_at: string | null;
      proof_path: string | null;
    }>();

  if (!row || !row.requested_at) {
    return Response.json({ error: "مفيش طلب دفع مفتوح بالرقم ده." }, { status: 404 });
  }
  if (row.settled_at) {
    return Response.json({ error: "الطلب اتأكد استلامه بالفعل." }, { status: 409 });
  }

  // ملكية الطلب: الحساب المربوط، أو رقم الطالب/ولي الأمر مطابق لرقم حساب البوابة.
  let owner = row.portal_user_id === student.userId;
  if (!owner) {
    const { data: roster } = await admin
      .from("students")
      .select("student_phone, parent_phone, portal_user_id")
      .eq("id", row.student_id)
      .maybeSingle<{
        student_phone: string | null;
        parent_phone: string | null;
        portal_user_id: string | null;
      }>();
    const mine = tail9(student.whatsapp);
    const theirs = new Set(
      [tail9(roster?.student_phone), tail9(roster?.parent_phone)].filter(Boolean) as string[]
    );
    if (roster?.portal_user_id === student.userId || (mine && theirs.has(mine))) {
      owner = true;
      await admin
        .from("payments")
        .update({ portal_user_id: student.userId })
        .eq("id", row.id);
    }
  }

  if (!owner) {
    return Response.json({ error: "الطلب ده مش لحسابك." }, { status: 403 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const signature = SIGNATURES.find((candidate) => candidate.test(buffer));
  if (!signature) {
    return Response.json(
      { error: "الملف لازم يكون صورة (JPG أو PNG أو WebP) أو PDF." },
      { status: 415 }
    );
  }

  const path = `${row.teacher_id}/${row.id}/${Date.now()}.${signature.ext}`;
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(path, buffer, { contentType: signature.mime, upsert: false });

  if (uploadError) {
    return Response.json({ error: "مقدرناش نرفع الإثبات. جرّب تاني." }, { status: 500 });
  }

  if (row.proof_path) {
    await admin.storage.from(BUCKET).remove([row.proof_path]);
  }

  const { error: updateError } = await admin
    .from("payments")
    .update({
      proof_path: path,
      proof_mime: signature.mime,
      proof_size: buffer.byteLength,
      proof_uploaded_at: new Date().toISOString(),
    })
    .eq("id", row.id);

  if (updateError) {
    await admin.storage.from(BUCKET).remove([path]);
    return Response.json({ error: "مقدرناش نحفظ الإثبات. جرّب تاني." }, { status: 500 });
  }

  return Response.json({ ok: true, payment_id: row.id, mime: signature.mime }, { status: 201 });
}
