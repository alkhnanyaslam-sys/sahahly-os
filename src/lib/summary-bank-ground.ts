import type { SupabaseClient } from "@supabase/supabase-js";
import {
  regularStudentSourceFilter,
  sourceAllowedForStudent,
  studentSourceGate,
} from "@/lib/source-books";
import { PRINTABLE_ANSWER_STATUSES } from "@/lib/student-track";
import {
  gradeScopeOrFilters,
  type StudentGradeScope,
} from "@/lib/question-grade-core";
import { questionLanguageOrFilter } from "@/lib/question-language-core";
import { subjectLabel } from "@/lib/utils";
import { normalizeSubjectName } from "@/lib/student-personalization-core";
import {
  buildBankGrounding,
  summaryTopicWords,
  type BankGroundRow,
  type BankGrounding,
} from "@/lib/summary-source-core";

/**
 * تأريض ملخص «موضوع فقط» بمادة موثّقة من بنك الأسئلة قدر الإمكان.
 *
 * نفس بوابات خدمة البنك للطالب العادي، بلا استثناء للمدرس: مصادر
 * موثّقة مسموح بخدمتها فقط (وزاري/داخلي/مرخّص موثّق، و`serving=true`)،
 * وحالات إجابة قابلة للخدمة فقط — الملخص ممكن يتبعت للطلاب، فالمادة
 * التجارية المحتجزة ما تدخلش التوليد من باب خلفي. للطالب كمان نطاق
 * صفه/نظامه/شعبته ولغة دراسته، فالتأريض من منهجه هو مش من منهج غيره.
 *
 * الفشل هنا مش فشل توليد: أي عطل قراءة (بما فيه بوابة المصادر
 * fail-closed) بيرجع null، والملخص يتولّد «موضوع فقط» ويتوسم كده
 * بصراحة بدل ما الطلب كله يقع أو المادة تتسرّب من مصدر مقفول.
 */
export async function bankGroundingForSummary(
  admin: SupabaseClient,
  input: {
    subject: string;
    topic: string;
    /** نطاق صف الطالب؛ غيابه (مدرس) = مادته المقفولة بس. */
    gradeScope?: StudentGradeScope | null;
    /** لغة أسئلة الطالب المحفوظة؛ غيابها = بلا فلتر لغة. */
    language?: string | null;
  }
): Promise<BankGrounding | null> {
  const topic = input.topic.trim();
  const words = summaryTopicWords(topic);
  if (!topic || words.length === 0) return null;

  try {
    const gate = await studentSourceGate(admin);

    // اسم المادة في البنك قد يختلف عن صياغة ملف المدرس («عربي» مقابل
    // «اللغة العربية»)؛ الاسم المرجعي من جدول المواد هو المرشح الأول،
    // وبعده صيغ «ال» المكافئة، وبنقف عند أول مادة تأريض كافية.
    const base = subjectLabel(input.subject);
    let referenceName = "";
    try {
      const { data: subjectRows } = await admin
        .from("subjects")
        .select("name")
        .eq("is_active", true)
        .abortSignal(AbortSignal.timeout(5000));
      // تساوي الاسم المطبّع كاملًا بس: مطابقة كلمة مشتركة كانت هتخلط
      // «اللغة العربية» بـ«اللغة الإنجليزية» في كلمة «اللغة».
      const match = ((subjectRows ?? []) as { name: string }[]).find(
        (row) => normalizeSubjectName(row.name) === normalizeSubjectName(base)
      );
      referenceName = match?.name ?? "";
    } catch {
      // جدول المواد مرجع تحسيني؛ غيابه ما يوقفش التأريض بالصيغ التانية.
    }
    const candidates = [
      ...new Set(
        [
          referenceName,
          base,
          base.replace(/^[اإآ]ل/, ""),
          `ال${base.replace(/^[اإآ]ل/, "")}`,
        ].filter(Boolean)
      ),
    ];

    // ترشيح بالموضوع جوه الاستعلام نفسه: كلمات الموضوع بصياغتها
    // الأصلية في عمود التصنيف (التطبيع بيحوّل «ة» لـ«ه» فالمطابقة
    // الحرفية في القاعدة كانت هتفشل)، مع تنقية رموز PostgREST.
    const topicFilter = topic
      .split(/[^\p{L}\p{N}]+/u)
      .map((word) => word.replace(/[%_,()"]/g, ""))
      .filter((word) => word.length >= 3)
      .slice(0, 4)
      .map((word) => `topic.ilike."%${word}%"`)
      .join(",");

    for (const subject of candidates) {
      let query = (admin.from("question_bank") as any)
        .select("topic, question, explanation, model_answer, source_book")
        .eq("subject", subject)
        .in("answer_status", [...PRINTABLE_ANSWER_STATUSES])
        .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
        .eq("figure_quarantined", false)
        .or("preferred.is.null,preferred.eq.true")
        .or(regularStudentSourceFilter(gate));
      if (topicFilter) query = query.or(topicFilter);
      if (input.gradeScope) {
        for (const filter of gradeScopeOrFilters(input.gradeScope)) {
          query = query.or(filter);
        }
      }
      if (input.language) {
        query = query.or(questionLanguageOrFilter(input.language));
      }

      const { data, error } = await query
        .limit(60)
        .abortSignal(AbortSignal.timeout(5000));
      if (error || !data) continue;

      // إعادة فحص المصدر على الصفوف الراجعة: شرط الاستعلام ترشيح،
      // والحكم الأخير هنا — نفس قاعدة أسطح البنك والكويز.
      const rows = (data as BankGroundRow[]).filter((row) =>
        sourceAllowedForStudent(row.source_book, gate, false)
      );
      const grounding = buildBankGrounding(topic, rows);
      if (grounding) return grounding;
    }
    return null;
  } catch (error) {
    console.warn(
      "summary bank grounding unavailable, falling back to topic-only",
      error instanceof Error ? error.message : error
    );
    return null;
  }
}
