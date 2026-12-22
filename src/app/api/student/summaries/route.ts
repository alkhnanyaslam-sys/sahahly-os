import { firstZodError } from "@/lib/validation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest, refundRequest } from "@/lib/rate-limit";
import { trialState } from "@/lib/student-trial";
import { getPlatformSettings } from "@/lib/platform-settings";
import { generateSummary, SummaryRejectedError } from "@/lib/gemini";
import { groundQuotes } from "@/lib/summary-ground";
import { styleGuideForStudent } from "@/lib/external-books";
import { STUDENT_SUMMARY_KINDS } from "@/lib/summary-kinds";
import { aiErrorCode, logAiError } from "@/lib/ai-errors";

export const runtime = "nodejs";
export const maxDuration = 120;

const DAILY_LIMIT = 5;
/** أقل من كده يعتبر مصدرًا قصيرًا، والصفحة تقول للطالب إن الملخص على قدر الملف. */
const SHORT_SOURCE_WORDS = 400;

const bodySchema = z.object({
  subject: z.string().trim().min(2, "اكتب المادة.").max(100, "اسم المادة طويل."),
  topic: z.string().trim().max(200, "الموضوع طويل.").optional(),
  kind: z.enum(STUDENT_SUMMARY_KINDS, { errorMap: () => ({ message: "اختار نوع الملخص." }) }),
  /** لو موجود، الملخص من نص الملف ده فقط، والاقتباسات تُتحقق منه. */
  material_id: z.string().uuid("الملف مش مظبوط.").optional(),
});

const LANGUAGE_NAMES: Record<string, string> = {
  ar: "العربية",
  en: "English",
  fr: "Français",
  de: "Deutsch",
};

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
  if (!sameOrigin(request)) return Response.json({ error: "الطلب ده مش مسموح من هنا." }, { status: 403 });

  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    const response = studentAuthErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
  }

  const settings = await getPlatformSettings();
  const trial = trialState(student.createdAt, new Date(), settings.trialDays);
  if (trial.expired) {
    return Response.json(
      {
        error:
          "تجربتك المجانية خلصت. اشترك من صفحة المدفوعات — حوّل المبلغ على رقم المدرس وارفع صورة التحويل — وبعد ما يتأكد الاشتراك تقدر تعمل ملخصات تاني.",
      },
      { status: 402 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error, "البيانات ناقصة أو مش مظبوطة. راجعها وجرّب تاني.") }, { status: 400 });
  }
  const input = parsed.data;

  const admin = createAdminClient();

  let sourceText: string | null = null;
  let sourceLabel = "ملخص عام من غير مادة مرفوعة";
  let sourceKind: "material" | "topic" = "topic";
  let truncated = false;
  let sourceShort = false;

  if (input.material_id) {
    const { data: material } = await admin
      .from("student_materials")
      .select("id, file_name, page_count, extracted_text, text_truncated, text_state")
      .eq("id", input.material_id)
      .eq("user_id", student.userId)
      .maybeSingle();

    if (!material) return Response.json({ error: "الملف ده مش موجود." }, { status: 404 });
    if (material.text_state !== "ok" || !material.extracted_text) {
      return Response.json(
        {
          // «scanned» حكم الموديل على الملف إنه مش مقروء - ده عيب الملف فعلًا.
          // «failed» عطل عندنا وقت المعالجة، والرسالة اللي بتتهم الملف بتخلي
          // الطالب يعيد الرفع وهو مش غلطان.
          error:
            material.text_state === "scanned"
              ? "الملف ده مش مقروء، فمفيش ملخص منه. ارفع نسخة أوضح."
              : "الملف اترفع بس معالجته وقفت. جرّب تاني بعد شوية.",
        },
        { status: 422 }
      );
    }

    sourceText = String(material.extracted_text);
    sourceLabel = String(material.file_name);
    sourceKind = "material";
    truncated = Boolean(material.text_truncated);
    sourceShort = sourceText.split(/\s+/).filter(Boolean).length < SHORT_SOURCE_WORDS;
  }

  const topic = input.topic?.trim() || null;
  if (!sourceText && !topic) {
    return Response.json({ error: "اكتب الدرس أو الموضوع، أو اختار ملفًا من ملفاتك." }, { status: 400 });
  }

  // الحد اليومي بعد التحقق: محاولة ناقصة أو ملف غير مقروء ما تاخدش من رصيد الطالب.
  if (!(await allowRequest("student-summary", student.userId, 86_400, DAILY_LIMIT))) {
    return Response.json(
      { error: `الحد اليومي ${DAILY_LIMIT} ملخصات. جرّب بكرة.` },
      { status: 429 }
    );
  }

  try {
    const styleGuide = await styleGuideForStudent(admin, {
      userId: student.userId,
      subjectName: input.subject,
      query: topic || (sourceText ? sourceText.slice(0, 800) : input.subject),
    });
    const generated = await generateSummary({
      kind: input.kind,
      sourceKind: sourceKind === "material" ? "file" : "none",
      subject: input.subject,
      topic,
      sourceText,
      truncated,
      languageName: LANGUAGE_NAMES[student.studyLanguage] ?? "العربية",
      age: student.age,
      styleGuide: styleGuide.prompt || null,
    });

    const grounded = groundQuotes(generated, sourceText);

    const { data: row, error: insertError } = await admin
      .from("student_summaries")
      .insert({
        user_id: student.userId,
        subject: input.subject,
        topic,
        kind: input.kind,
        source_kind: sourceKind,
        source_material_id: input.material_id ?? null,
        source_label: sourceLabel,
        content: grounded.content as unknown as Record<string, unknown>,
        verified_quotes: grounded.verified,
        dropped_quotes: grounded.dropped,
        source_short: sourceShort,
        style_sources: styleGuide.sources.length > 0 ? styleGuide.sources : null,
      })
      .select("id")
      .single<{ id: string }>();

    if (insertError || !row) throw new Error("insert");

    return Response.json({ ok: true, id: row.id }, { status: 201 });
  } catch (error) {
    logAiError("student-summary", error);

    // فشل التوليد ما ياخدش من رصيد الطالب. الاستثناء الوحيد: الملخص رجع
    // واترفض عندنا (JSON غلط أو ناقص) — الرد هنا معناه إن الإجابة نفسها
    // مش مقبولة، وردّ الرصيد كان هيخلي المحاولة تتكرر ببلاش لحد ما تعدّي.
    if (!(error instanceof SummaryRejectedError)) {
      const refunded = await refundRequest("student-summary", student.userId, 86_400);
      console.warn("summary generation failed, allowance refunded:", refunded);
    } else {
      console.warn("summary rejected by quality check, allowance kept.");
    }

    return Response.json(
      { error: "مقدرناش نعمل الملخص. جرّب تاني.", code: aiErrorCode(error) },
      { status: 502 }
    );
  }
}
