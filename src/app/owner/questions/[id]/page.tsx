import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import { optionsOf } from "@/lib/owner-question-shared";
import { bankTable, loadSourceBooks, tableOf } from "@/lib/owner-questions-server";
import { figurePathsOf, signFigurePaths } from "@/lib/quiz-figures";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateAr } from "@/lib/utils";
import { Tone } from "@/components/owner/ui";
import { OwnerHead } from "../../_demo";
import { QuestionForm } from "@/components/owner/QuestionForm";

export const metadata: Metadata = { title: "تفاصيل السؤال" };
export const dynamic = "force-dynamic";

interface QuestionRow {
  id: string;
  subject: string | null;
  topic: string | null;
  level: string | null;
  stage: string | null;
  format: string | null;
  language: string | null;
  question: string | null;
  options: unknown;
  correct_index: number | null;
  model_answer: string | null;
  explanation: string | null;
  source: string | null;
  source_book: string | null;
  lesson_key: string | null;
  year: number | null;
  has_figure: boolean | null;
  needs_figure: boolean | null;
  figures: unknown;
  quality_flags: unknown;
  answer_status: string | null;
  hold_reason: string | null;
  row_state: string | null;
  check_status: string | null;
  question_hash: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export default async function OwnerQuestionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminScope("content.view");
  const { id } = await params;
  const admin = createAdminClient();

  const [{ data, error }, subjectsCache, sourceBooks] = await Promise.all([
    bankTable(admin)
      .select(
        "id, subject, topic, level, stage, format, language, question, options, correct_index, model_answer, explanation, source, source_book, lesson_key, year, has_figure, needs_figure, figures, quality_flags, answer_status, hold_reason, row_state, check_status, question_hash, created_at, updated_at"
      )
      .eq("id", id)
      .maybeSingle()
      .abortSignal(ownerTimeout(10000)),
    tableOf(admin, "bank_subjects_cache")
      .select("subject")
      .order("count", { ascending: false })
      .limit(100)
      .abortSignal(ownerTimeout()),
    loadSourceBooks(admin),
  ]);

  if (error) {
    return (
      <div className="space-y-5">
        <OwnerHead back={false} title="تفاصيل السؤال" />
        <p role="alert" className="nz-x-alert error">
          تعذّرت قراءة السؤال — القاعدة مشغولة غالبًا. أعد التحميل.
        </p>
      </div>
    );
  }
  if (!data) notFound();
  const row = data as QuestionRow;

  const signed = await signFigurePaths(admin, figurePathsOf(row.figures)).catch(
    () => new Map<string, string>()
  );
  const figureUrls = [...signed.values()];
  const subjects: string[] =
    !subjectsCache.error && Array.isArray(subjectsCache.data)
      ? subjectsCache.data.map((item: { subject: string }) => item.subject)
      : [];

  const qualityFlags = Array.isArray(row.quality_flags)
    ? row.quality_flags.map((flag) => String(flag))
    : row.quality_flags && typeof row.quality_flags === "object"
      ? Object.keys(row.quality_flags as Record<string, unknown>)
      : [];

  return (
    <div className="space-y-5">
      <OwnerHead
        title="تفاصيل السؤال وتحريره"
        sub="معاينة كطالب على اليسار والتحرير على اليمين. كل حفظ يُسجَّل في التدقيق، ولا حذف نهائيًا — الإخفاء بالحجز مع سبب."
      extra={<>
        <Link href="/owner/questions" className="nz-x-ghost">
          <DemoIcon name="arrow" size={16} /> رجوع للبنك
        </Link>
      </>} />

      <section className="nz-x-card flex flex-wrap items-center gap-2 p-4 text-sm" aria-label="بيانات السؤال الوصفية">
        <Tone tone="quiet">المعرّف: <span dir="ltr">{row.id}</span></Tone>
        <Tone tone={row.row_state && row.row_state !== "ready" ? "danger" : "success"}>
          حالة الصف: {row.row_state ?? "ready (افتراضي)"}
        </Tone>
        {row.check_status ? <Tone tone="brand">الفحص: {row.check_status}</Tone> : null}
        {row.source ? <Tone tone="quiet">المصدر الداخلي: {row.source}</Tone> : null}
        {row.lesson_key ? <Tone tone="quiet">الدرس: {row.lesson_key}</Tone> : null}
        {row.year ? <Tone tone="quiet">السنة: {row.year}</Tone> : null}
        <Tone tone={row.needs_figure ? (figureUrls.length > 0 ? "success" : "danger") : "quiet"}>
          {row.needs_figure
            ? figureUrls.length > 0
              ? "يحتاج صورة وهي مرفقة"
              : "يحتاج صورة وبلا صورة متاحة"
            : "لا يحتاج صورة"}
        </Tone>
        {qualityFlags.map((flag) => (
          <Tone key={flag} tone="warning">
            علم جودة: {flag}
          </Tone>
        ))}
        <span className="nz-x-muted">
          أُضيف {row.created_at ? formatDateAr(row.created_at) : "—"}
          {row.updated_at ? ` · آخر تعديل ${formatDateAr(row.updated_at)}` : ""}
        </span>
      </section>

      {row.row_state && row.row_state !== "ready" ? (
        <p className="nz-x-alert warning">
          حالة الصف «{row.row_state}» توقف هذا السؤال عن الخدمة حتى لو كانت حالة إجابته منشورة.
          التحرير هنا لا يغيّر حالة الصف حتى لا يدهس تأكيدًا قائمًا.
        </p>
      ) : null}

      <QuestionForm
        initial={{
          id: row.id,
          subject: row.subject ?? "",
          topic: row.topic ?? "",
          level: row.level ?? "",
          stage: row.stage ?? "",
          format: row.format ?? "mcq",
          language: row.language ?? "ar",
          question: row.question ?? "",
          options: optionsOf(row.options),
          correctIndex: row.correct_index,
          modelAnswer: row.model_answer ?? "",
          explanation: row.explanation ?? "",
          sourceBook: row.source_book ?? "",
          answerStatus: row.answer_status ?? "held",
          holdReason: row.hold_reason ?? "",
        }}
        subjects={subjects}
        sourceBooks={sourceBooks.rows.map((book) => book.name)}
        figureUrls={figureUrls}
      />
    </div>
  );
}
