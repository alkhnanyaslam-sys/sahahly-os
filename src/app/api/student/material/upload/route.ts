import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";
import { readMaterialPdf } from "@/lib/gemini";
import { aiErrorCode, aiErrorMessage, logAiError } from "@/lib/ai-errors";
import { studentPlanFor } from "@/lib/student-plan";
import { packageAllowed, packageOffMessage } from "@/lib/packages";
import { pdfPageCapMessage } from "@/lib/pdf-pages";
import { countPdfPagesExact } from "@/lib/pdf-pages-server";
import { discardStoredObject, pathBelongsToUser, readStoredObject, sniffUploadType } from "@/lib/storage-upload";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_BYTES = 15 * 1024 * 1024;
const DAILY_UPLOADS = 3;
const TEXT_CAP = 20_000;
const BUCKET = "student-material";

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
 * الخطوة التانية من الرفع: الملف بقى في التخزين، والسيرفر بيقراه ويتحقق منه
 * ويسجّل الصف. الراوت ده مابيستقبلش بايتات من الطلب، فحد 4.5 ميجابايت بتاع
 * Vercel مالوش علاقة بحجم الملف - اللي بيحدد الحجم هو الفحص تحت.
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

  const body = (await request.json().catch(() => null)) as { path?: unknown; name?: unknown } | null;
  const path = typeof body?.path === "string" ? body.path : "";
  const name = typeof body?.name === "string" ? body.name : "";
  if (!pathBelongsToUser(path, student.userId)) {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const admin = createAdminClient();
  const stored = await readStoredObject(admin, BUCKET, path, MAX_BYTES);
  if (!stored.ok) {
    return Response.json({ error: stored.reason }, { status: stored.status });
  }
  const buffer = stored.object.bytes;

  // فحص التوقيع الفعلي، لا الامتداد ولا النوع المُعلن.
  // الملف إما PDF أو صورة موبايل لصفحة كتاب - اللي بيقرره المحتوى مش الاسم.
  const sniffed = sniffUploadType(buffer);
  if (!sniffed) {
    await discardStoredObject(admin, BUCKET, path);
    return Response.json({ error: "الملف مش PDF ولا صورة مقروءة (JPEG أو PNG أو WebP)." }, { status: 415 });
  }
  if (sniffed.kind === "unsupported") {
    await discardStoredObject(admin, BUCKET, path);
    return Response.json({ error: sniffed.reason }, { status: 415 });
  }

  // منع التكرار بـ SHA-256: نفس الملف بالبايت لو اترفع قبل كده لنفس الطالب،
  // بنرجّعه بدل ما نقراه تاني ونطلع ملخص تاني ونحرق استدعاء موديل. الكائن
  // الجديد بيتشال عشان مافضلش نسخة مكررة في التخزين.
  const contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
  const { data: existing } = await admin
    .from("student_materials")
    .select("id, text_state, summary, page_count")
    .eq("user_id", student.userId)
    .eq("content_hash", contentHash)
    .maybeSingle();

  if (existing) {
    await discardStoredObject(admin, BUCKET, path);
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
    await discardStoredObject(admin, BUCKET, path);
    return Response.json({ error: packageOffMessage("student", plan.label) }, { status: 403 });
  }
  // الصورة صفحة واحدة؛ عدد الصفحات بيتقاس من الملف لما يكون PDF.
  // العدّ الحقيقي بـpdfjs وفشل القراءة رفض: العدّ بالـregex كان بيرجع
  // null على الملفات المضغوطة الكائنات، فالسقف كان بيتلغي والملف كله
  // (لحد 15 ميجا ومئات الصفحات) بيروح للموديل على حساب المنصة.
  const pages = sniffed.kind === "pdf" ? await countPdfPagesExact(buffer) : 1;
  if (pages === null) {
    await discardStoredObject(admin, BUCKET, path);
    return Response.json(
      { error: "مقدرناش نقرا ملف الـPDF ده. جرّب نسخة تانية سليمة." },
      { status: 415 }
    );
  }
  if (pages > plan.limits.pdfPagesPerFile) {
    await discardStoredObject(admin, BUCKET, path);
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
    await discardStoredObject(admin, BUCKET, path);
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
    await discardStoredObject(admin, BUCKET, path);
    return Response.json(
      { error: `الحد اليومي ${DAILY_UPLOADS} ملفات. جرّب بكرة.` },
      { status: 429 }
    );
  }

  const { data: row, error: insertError } = await admin
    .from("student_materials")
    .insert({
      user_id: student.userId,
      storage_path: path,
      file_name: (name || "material.pdf").slice(0, 120),
      byte_size: buffer.byteLength,
      content_hash: contentHash,
    })
    .select("id")
    .single<{ id: string }>();

  if (insertError || !row) {
    await discardStoredObject(admin, BUCKET, path);
    return Response.json({ error: "مقدرناش نحفظ الملف. جرّب تاني." }, { status: 500 });
  }
  const materialId = row.id;

  try {
    const read = await readMaterialPdf({
      mimeType: sniffed.mimeType,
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
            (sniffed.kind === "image"
              ? "الصورة مش واضحة كفاية لقراءة الصفحة. صوّرها بإضاءة أحسن، وخلي الورقة كاملة في الكادر، وارفعها تاني."
              : "الملف مقروء بصعوبة: الصفحات صور ممسوحة أو الخط غير واضح، فمش هنطلع ملخصًا ممكن يكون غلط."),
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
      .from(BUCKET)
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
      kind: sniffed.kind,
      pages: sniffed.kind === "image" ? 1 : read.page_count,
      characters: full.length,
      truncated,
      preview: stored.slice(0, 400),
    });
  } catch (error) {
    await admin.from("student_materials").update({ text_state: "failed" }).eq("id", materialId);
    logAiError("material-upload", error);
    return Response.json(
      // الخدمة مشغولة مش عيب في الصورة: الرسالة اللي بتتهم الصورة بتخلي الطالب
      // يعيد الرفع خمس مرات وهو مش غلطان. الحكم على الصورة بييجي من الموديل
      // نفسه (readable=false) في الفرع اللي فوق، مش من عطل شبكة.
      { error: aiErrorMessage(error, "مقدرناش نقرا الملف دلوقتي. جرّب تاني بعد شوية."), code: aiErrorCode(error) },
      { status: 502 }
    );
  }
}
