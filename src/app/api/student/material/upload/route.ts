import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { readMaterialPdf } from "@/lib/gemini";
import { aiErrorCode, logAiError } from "@/lib/ai-errors";
import { studentPlanFor } from "@/lib/student-plan";
import { packageAllowed, packageOffMessage } from "@/lib/packages";
import { countPdfPages, pdfPageCapMessage } from "@/lib/pdf-pages";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 15 * 1024 * 1024;
const DAILY_UPLOADS = 3;
const TEXT_CAP = 20_000;

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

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

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "ارفع ملف PDF." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "الملف أكبر من 15 ميجابايت. صغّره وجرّب تاني." }, { status: 413 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // فحص التوقيع الفعلي، لا الامتداد ولا نوع المُعلن.
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    return Response.json({ error: "الملف مش PDF صالح." }, { status: 415 });
  }

  const admin = createAdminClient();

  // منع التكرار بـ SHA-256: نفس الملف بالبايت لو اترفع قبل كده لنفس الطالب،
  // بنرجّعه بدل ما نقراه تاني ونطلع ملخص تاني ونحرق استدعاء موديل.
  const contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
  const { data: existing } = await admin
    .from("student_materials")
    .select("id, text_state, summary, page_count")
    .eq("user_id", student.userId)
    .eq("content_hash", contentHash)
    .maybeSingle();

  if (existing) {
    return Response.json(
      {
        ok: true,
        id: existing.id,
        duplicate: true,
        state: existing.text_state,
        page_count: existing.page_count,
        summary: existing.summary,
        reason: "الملف ده اترفع قبل كده، فبنستخدم النسخة الموجودة بدل ما نعالجه تاني.",
      },
      { status: 200 }
    );
  }

  // حدود الباقة: عدد صفحات الملف الواحد، وعدد الملفات في الشهر.
  // بتتفرض هنا على السيرفر مش في الشاشة بس.
  const plan = await studentPlanFor(student.userId);
  if (!(await packageAllowed("student", plan.plan, student.userId))) {
    return Response.json({ error: packageOffMessage("student", plan.label) }, { status: 403 });
  }
  const pages = await countPdfPages(file);
  if (pages !== null && pages > plan.limits.pdfPagesPerFile) {
    return Response.json(
      { error: pdfPageCapMessage(pages, plan.limits.pdfPagesPerFile, plan.label) },
      { status: 413 }
    );
  }

  // الباقة المجانية حدها مدى الحياة («ملفين مرة واحدة عند التسجيل»)،
  // فبنعد كل ملفات الطالب. الباقي شهري.
  const lifetime = plan.limits.filesLifetime === true;
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  let filesQuery = admin
    .from("student_materials")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId);
  if (!lifetime) filesQuery = filesQuery.gte("created_at", monthStart.toISOString());
  const { count: usedFiles } = await filesQuery;

  if ((usedFiles ?? 0) >= plan.limits.filesPerMonth) {
    return Response.json(
      {
        error: lifetime
          ? `وصلت لحد ${plan.label}: ${plan.limits.filesPerMonth} ملفات مرة واحدة عند التسجيل، ورفعت ${usedFiles} خلاص. لو محتاج ترفع أكتر، رقّي باقتك.`
          : `وصلت لحد ${plan.label}: ${plan.limits.filesPerMonth} ملفات في الشهر، ورفعت ${usedFiles} خلاص. الملفات بترجع تتجدد أول الشهر الجاي، ولو محتاج أكتر من كده ابعت للمدرس يرفعلك الباقة.`,
      },
      { status: 429 }
    );
  }

  // الحد اليومي بعد فحص التكرار: الملف المكرر مش بياخد خانة من حد اليوم،
  // لأنه أصلاً متقرا ومتلخص قبل كده.
  if (!(await allowRequest("student-material-upload", student.userId, 86_400, DAILY_UPLOADS))) {
    return Response.json(
      { error: `الحد اليومي ${DAILY_UPLOADS} ملفات. جرّب بكرة.` },
      { status: 429 }
    );
  }

  const { data: row, error: insertError } = await admin
    .from("student_materials")
    .insert({
      user_id: student.userId,
      storage_path: "pending",
      file_name: file.name.slice(0, 120) || "material.pdf",
      byte_size: buffer.byteLength,
      content_hash: contentHash,
    })
    .select("id")
    .single<{ id: string }>();

  if (insertError || !row) {
    return Response.json({ error: "مقدرناش نحفظ الملف. جرّب تاني." }, { status: 500 });
  }
  const materialId = row.id;

  const path = `${student.userId}/${materialId}.pdf`;
  const { error: uploadError } = await admin.storage
    .from("student-material")
    .upload(path, buffer, { contentType: "application/pdf", upsert: false });

  if (uploadError) {
    await admin.from("student_materials").delete().eq("id", materialId);
    return Response.json({ error: "مقدرناش نرفع الملف. جرّب تاني." }, { status: 500 });
  }

  await admin.from("student_materials").update({ storage_path: path }).eq("id", materialId);

  try {
    const read = await readMaterialPdf({
      mimeType: "application/pdf",
      base64: buffer.toString("base64"),
    });

    if (!read.readable || read.text.trim().length < 40) {
      await admin
        .from("student_materials")
        .update({
          text_state: "scanned",
          page_count: read.page_count || null,
          summary: null,
        })
        .eq("id", materialId);

      return Response.json(
        {
          ok: false,
          id: materialId,
          state: "scanned",
          reason:
            read.reason ||
            "الملف مقروء بصعوبة: الصفحات صور ممسوحة أو الخط غير واضح، فمش هنطلع ملخصًا ممكن يكون غلط.",
        },
        { status: 422 }
      );
    }

    const full = read.text.trim();
    const stored = full.slice(0, TEXT_CAP);
    const truncated = full.length > TEXT_CAP;
    const textPath = `${student.userId}/${materialId}.txt`;

    // النص الكامل بجوار الملف؛ لو الرفع فشل منسجّلش مسارًا مش موجود.
    const { error: textUploadError } = await admin.storage
      .from("student-material")
      .upload(textPath, Buffer.from(full, "utf-8"), { contentType: "text/plain", upsert: true });

    await admin
      .from("student_materials")
      .update({
        text_state: "ok",
        page_count: read.page_count || null,
        extracted_text: stored,
        text_truncated: truncated,
        text_path: textUploadError ? null : textPath,
      })
      .eq("id", materialId);

    return Response.json({
      ok: true,
      id: materialId,
      pages: read.page_count,
      characters: full.length,
      truncated,
      preview: stored.slice(0, 400),
    });
  } catch (error) {
    await admin.from("student_materials").update({ text_state: "failed" }).eq("id", materialId);
    logAiError("material-upload", error);
    return Response.json(
      { error: "مقدرناش نقرا الملف. ارفع نسخة أوضح.", code: aiErrorCode(error) },
      { status: 502 }
    );
  }
}
