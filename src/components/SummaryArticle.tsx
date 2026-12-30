import type { ReactNode } from "react";
import { bidi, isolateNotation } from "@/lib/text-dir";
import { toArabicDigits } from "@/lib/utils";
import PrintButton from "@/components/PrintButton";
import { kindLabel } from "@/lib/summary-kinds";
import { summarySourceLabel, type SummarySourceKind } from "@/lib/summary-source-core";
import { DemoIcon } from "@/components/DemoIcon";
import ReadingShell from "@/components/ReadingMode";

/**
 * عرض الملخص: نفس الشكل للطالب والمدرس، والفرق في الأقسام اللي كل واحد بيشوفها.
 * كل كتلة تسأل عن اتجاه نصها هي (bidi)، والتعبيرات الرياضية معزولة (isolateNotation)
 * عشان (2، 3) ما تتقلبش في جملة عربية.
 */

export interface SummarySectionShape {
  heading: string;
  body: string;
  quote?: string;
  quote_verified?: boolean;
}

export interface SummaryContentShape {
  title: string;
  intro: string;
  sections: SummarySectionShape[];
  key_points: string[];
  definitions: { term: string; meaning: string }[];
  formulas: string[];
  examples: { title: string; steps: string[] }[];
  mistakes: string[];
  exam_tips: string[];
  teaching_plan: string[];
  marking_notes: string[];
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function sectionList(value: unknown): SummarySectionShape[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const heading = typeof row.heading === "string" ? row.heading : "";
    const body = typeof row.body === "string" ? row.body : "";
    if (!heading || !body) return [];
    const quote = typeof row.quote === "string" && row.quote.trim() ? row.quote.trim() : undefined;
    return [{ heading, body, quote, quote_verified: row.quote_verified === true }];
  });
}

/** المحتوى مخزّن JSON؛ الشكل هنا هو الحارس، فصفحة قديمة أو ناقصة لا تكسر الصفحة. */
export function parseSummaryContent(raw: unknown): SummaryContentShape | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const title = typeof row.title === "string" ? row.title.trim() : "";
  const intro = typeof row.intro === "string" ? row.intro.trim() : "";
  if (!title && !intro) return null;

  const definitions = Array.isArray(row.definitions)
    ? row.definitions.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const entry = item as Record<string, unknown>;
        const term = typeof entry.term === "string" ? entry.term.trim() : "";
        const meaning = typeof entry.meaning === "string" ? entry.meaning.trim() : "";
        return term && meaning ? [{ term, meaning }] : [];
      })
    : [];

  const examples = Array.isArray(row.examples)
    ? row.examples.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const entry = item as Record<string, unknown>;
        const steps = strings(entry.steps);
        if (steps.length === 0) return [];
        return [{ title: typeof entry.title === "string" ? entry.title.trim() : "", steps }];
      })
    : [];

  return {
    title: title || "ملخص",
    intro,
    sections: sectionList(row.sections),
    key_points: strings(row.key_points),
    definitions,
    formulas: strings(row.formulas),
    examples,
    mistakes: strings(row.mistakes),
    exam_tips: strings(row.exam_tips),
    teaching_plan: strings(row.teaching_plan),
    marking_notes: strings(row.marking_notes),
  };
}

function Text({ value, className = "" }: { value: string; className?: string }) {
  const dir = bidi(value);
  return (
    <span
      dir={dir.dir}
      // العزل على العنصر نفسه: النص اللاتيني أو الرياضي جوه جملة عربية
      // بيتفرّق على المتصفح لو ورث اتجاه الفقرة، فالعلامات المحايدة (+ ½ =)
      // بتقفز لآخر السطر وتبقى المعادلة غلط على الشاشة.
      style={dir.dir === "ltr" ? { unicodeBidi: "isolate" } : undefined}
      className={`${dir.align} ${className}`}
    >
      {isolateNotation(value)}
    </span>
  );
}

const ARABIC_CHAR = /[\u0600-\u06FF]/;

/**
 * يفصل المعادلة عن شرطها العربي: «v = u + at» ثم «(بشرط ثبوت التسارع)».
 *
 * القوس لازم يروح مع الشرط مش مع المعادلة: القوس جوه نص لاتيني بيتعرض في
 * اتجاهه، وجوه نص عربي بيتعكس، فلو القوس الفاتح فضل مع المعادلة والقافل مع
 * الشرط بيطلع الاتنين في نفس الاتجاه ويقرأوا مقلوبين.
 */
function splitFormula(value: string): { math: string; note: string } {
  const index = value.search(ARABIC_CHAR);
  if (index <= 0) return { math: value.trim(), note: "" };
  let math = value.slice(0, index).trim().replace(/[،,;؛]\s*$/, "");
  let note = value.slice(index).trim();
  const opener = math.match(/[(\[«"']$/);
  if (opener) {
    note = opener[0] + note;
    math = math.slice(0, -1).trim();
  }
  return { math, note };
}

/**
 * سطر قانون: المعادلة وحدة LTR معزولة، والشرط العربي كتلة RTL جنبها.
 * من غير كده المعادلة بتتقطع على الشاشة ولو الـ HTML سليم.
 */
function FormulaLine({ value }: { value: string }) {
  const { math, note } = splitFormula(value);
  // سطر واحد باتجاه عربي: المعادلة كتلة معزولة تبدأ من اليمين، والشرط بعدها
  // شمالها. الاتجاه على السطر مش على الـ flex، عشان الترتيب ما يتقلبش مع المتصفح.
  return (
    <span dir="rtl" className="nz-reading-body-tight text-ink">
      <span dir="ltr" style={{ unicodeBidi: "isolate" }} className="font-latin">
        {math || value}
      </span>
      {note ? (
        <span dir="rtl" className="nz-reading-small ms-2 text-ink-muted">
          {note}
        </span>
      ) : null}
    </span>
  );
}

function List({ items, ordered = false }: { items: string[]; ordered?: boolean }) {
  return (
    <ol className="mt-2 list-none space-y-2">
      {items.map((item, index) => (
        <li key={index} className="nz-reading-body-tight flex gap-2 text-ink-soft">
          {ordered ? (
            <span className="shrink-0 text-xs font-bold text-brand-deep dark:text-blue-200">
              {toArabicDigits(index + 1)}.
            </span>
          ) : (
            <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
          )}
          <Text value={item} />
        </li>
      ))}
    </ol>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="nz-reading-heading font-bold text-ink">{children}</h2>;
}

export default function SummaryArticle({
  content,
  kind,
  sourceKind,
  sourceLabel,
  truncated = false,
  shortSource = false,
  verifiedQuotes = 0,
  droppedQuotes = 0,
  audience = "student",
}: {
  content: SummaryContentShape;
  kind: string;
  sourceKind: SummarySourceKind;
  sourceLabel: string;
  truncated?: boolean;
  /** المصدر قصير: الصفحة تقول كده بدل ما الملخص يبان ناقص. */
  shortSource?: boolean;
  verifiedQuotes?: number;
  droppedQuotes?: number;
  audience?: "student" | "teacher";
}) {
  const isTeacher = audience === "teacher";

  return (
    <ReadingShell>
    <article className="rounded-card border border-line bg-white p-6 print:border-0 print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-brand-deep dark:text-blue-200">
            ملخص {kindLabel(kind)} · {isTeacher ? "للمدرس" : "للطالب"}
          </p>
          <h1 className="nz-reading-title mt-1 font-bold text-ink">
            <Text value={content.title} />
          </h1>
        </div>
        <div className="no-print">
          <PrintButton />
        </div>
      </header>

      {sourceKind === "topic" ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <DemoIcon name="info" size={16} />
            المصدر: موضوع فقط
          </p>
          <p className="nz-reading-small mt-1 text-amber-900">
            {isTeacher
              ? "الملخص ده اتولّد من اسم الموضوع بس، من غير ملف أو نص مرفق، ومش من مذكرتك ولا من مادتك المرفوعة. راجعه وعدّله على طريقة شرحك قبل ما تبعته لطلابك، أو اعمل ملخصًا من ملف أو نص لو عايزه من مادتك أنت."
              : "الملخص ده اتولّد من اسم الموضوع بس، من غير ملف أو نص مرفق، ومش من مذكرتك ولا من كتابك، وممكن يختلف عن اللي مدرسك بيشرحه. لو عايزه من مادتك أنت، اعمل ملخصًا من ملف أو نص."}
          </p>
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-line bg-surface-muted px-4 py-3">
          <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
            <DemoIcon name="doc" size={14} />
            المصدر: {summarySourceLabel(sourceKind)}
            {sourceLabel && sourceLabel !== summarySourceLabel(sourceKind) ? (
              <>
                {" — "}
                <span className="font-bold text-ink">
                  <Text value={sourceLabel} />
                </span>
              </>
            ) : null}
          </p>
          {verifiedQuotes > 0 ? (
            <p className="nz-reading-small mt-1 text-ink-muted">
              {toArabicDigits(verifiedQuotes)}{" "}
              {sourceKind === "text"
                ? "اقتباس من النص، متأكدين إنه موجود فيه حرفيًا."
                : "اقتباس من الملف، متأكدين إنه موجود فيه حرفيًا."}
            </p>
          ) : null}
          {sourceKind === "bank" ? (
            <p className="nz-reading-small mt-1 text-ink-muted">
              اتبنى على مادة موثّقة من بنك الأسئلة عن الموضوع، من غير اقتباسات منقولة.
            </p>
          ) : null}
          {droppedQuotes > 0 ? (
            <p className="nz-reading-small mt-1 flex items-start gap-1.5 text-amber-800">
              <DemoIcon name="alert" size={13} className="mt-0.5 shrink-0" />
              {toArabicDigits(droppedQuotes)} اقتباس مش متأكدين منه، فاتشال قبل ما يوصلك.
            </p>
          ) : null}
          {truncated ? (
            <p className="nz-reading-small mt-1 text-amber-800">
              الملف طويل، والملخص ده بيغطي الجزء الأول منه فقط.
            </p>
          ) : null}
          {shortSource ? (
            <p className="nz-reading-small mt-1 text-ink-muted">
              المصدر قصير، فالملخص ده بيغطي اللي فيه بالظبط — مش ناقص، ومش متضخّم.
            </p>
          ) : null}
        </div>
      )}

      {content.intro ? (
        <p className="nz-reading-body mt-5 text-ink-soft">
          <Text value={content.intro} />
        </p>
      ) : null}

      {content.sections.length > 0 ? (
        <div className="mt-6 space-y-6">
          {content.sections.map((section, index) => (
            <section key={index}>
              <Heading>
                <Text value={section.heading} />
              </Heading>
              <p className="nz-reading-body mt-2 text-ink-soft">
                <Text value={section.body} />
              </p>
              {section.quote && section.quote_verified ? (
                <blockquote className="mt-2 flex gap-2 rounded-lg border-r-4 border-blue-300 bg-brand-soft dark:border-navy-700 dark:bg-navy-800 px-3 py-2 nz-reading-small text-navy dark:text-blue-100">
                  <DemoIcon name="quote" size={14} className="mt-0.5 shrink-0" />
                  <span>
                    {sourceKind === "text" ? "من النص اللي لصقته: «" : "من الملف: «"}
                    <Text value={section.quote} />»
                  </span>
                </blockquote>
              ) : null}
            </section>
          ))}
        </div>
      ) : null}

      {content.key_points.length > 0 ? (
        <section className="mt-6">
          <Heading>أهم النقاط</Heading>
          <List items={content.key_points} />
        </section>
      ) : null}

      {content.definitions.length > 0 ? (
        <section className="mt-6">
          <Heading>مصطلحات</Heading>
          <dl className="mt-2 divide-y divide-line rounded-xl border border-line">
            {content.definitions.map((item, index) => (
              <div key={index} className="px-3 py-2">
                <dt className="nz-reading-body-tight font-bold text-ink">
                  <Text value={item.term} />
                </dt>
                <dd className="nz-reading-body-tight mt-0.5 text-ink-soft">
                  <Text value={item.meaning} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {content.formulas.length > 0 ? (
        <section className="mt-6">
          <Heading>قوانين</Heading>
          <ul className="mt-2 space-y-1.5">
            {content.formulas.map((formula, index) => (
              <li key={index} className="rounded-lg bg-surface-muted px-3 py-2">
                <FormulaLine value={formula} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {content.examples.length > 0 ? (
        <section className="mt-6">
          <Heading>أمثلة محلولة</Heading>
          <div className="mt-2 space-y-3">
            {content.examples.map((example, index) => (
              <div key={index} className="rounded-xl border border-line px-3 py-3">
                {example.title ? (
                  <p className="nz-reading-body-tight font-bold text-ink">
                    <Text value={example.title} />
                  </p>
                ) : null}
                <ol className="mt-1 space-y-1.5">
                  {example.steps.map((step, stepIndex) => (
                    <li key={stepIndex} className="nz-reading-body-tight flex gap-2 text-ink-soft">
                      <span className="shrink-0 text-xs font-bold text-brand-deep dark:text-blue-200" aria-hidden="true">
                        {toArabicDigits(stepIndex + 1)}.
                      </span>
                      <Text value={step} />
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {content.mistakes.length > 0 ? (
        <section className="mt-6">
          <Heading>أخطاء شائعة</Heading>
          <List items={content.mistakes} />
        </section>
      ) : null}

      {isTeacher && content.teaching_plan.length > 0 ? (
        <section className="mt-6">
          <Heading>خطة الشرح في الحصة</Heading>
          <List items={content.teaching_plan} ordered />
        </section>
      ) : null}

      {isTeacher && content.marking_notes.length > 0 ? (
        <section className="mt-6">
          <Heading>نقط التصحيح</Heading>
          <List items={content.marking_notes} />
        </section>
      ) : null}

      {content.exam_tips.length > 0 ? (
        <section className="mt-6">
          <Heading>قبل الامتحان</Heading>
          <List items={content.exam_tips} ordered />
        </section>
      ) : null}

      <footer className="nz-reading-small mt-8 border-t border-line pt-3 text-ink-muted">
        {sourceKind === "topic"
          ? isTeacher
            ? "ملخص مكتوب بالذكاء الاصطناعي من اسم الموضوع فقط، مش من مادة مرفوعة. راجعه وعدّله على طريقة شرحك قبل ما تعتمد عليه أو تبعته لطلابك."
            : "ملخص مكتوب بالذكاء الاصطناعي من اسم الموضوع فقط، مش من مادة مرفوعة ولا من كتابك. راجعه مع مذكرتك قبل ما تعتمد عليه."
          : sourceKind === "bank"
            ? isTeacher
              ? "ملخص مكتوب بالذكاء الاصطناعي ومتأرّض بمادة موثّقة من بنك أسئلة نظملي. راجعه وعدّله على طريقة شرحك قبل ما تعتمد عليه أو تبعته لطلابك."
              : "ملخص مكتوب بالذكاء الاصطناعي ومتأرّض بمادة موثّقة من بنك أسئلة نظملي. راجعه مع مذكرتك قبل ما تعتمد عليه."
            : isTeacher
              ? "ملخص مكتوب بالذكاء الاصطناعي من المصدر ده. راجعه على المصدر نفسه قبل ما تعتمد عليه في التحضير أو تبعته لطلابك."
              : "ملخص مكتوب بالذكاء الاصطناعي من المصدر ده. راجعه على المصدر نفسه قبل ما تعتمد عليه في المذاكرة."}
      </footer>
    </article>
    </ReadingShell>
  );
}
