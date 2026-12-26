"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useRef, useState } from "react";
import { PRINT_TOKENS } from "@/config/palette";
import { formatExamCheckLine, statsFromQuestions } from "@/lib/exam-check-line";
import { SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { createClient } from "@/lib/supabase/client";
import { cn, formatNumber } from "@/lib/utils";
import { friendlyClientError } from "@/lib/ai-errors";
import { superscript, toPrintSuperscript } from "@/lib/superscript";
import { checkQuestion } from "@/lib/exam-check";

// ملاحظة: طبقة الجودة عندها ExamQuestionStatus، بس الشكل اللي بيوصل للواجهة
// هنا أوسع منه، فالنوع محلي مؤقتًا. اتطلب منهم يوسّعوا النوع المشترك.
type CheckStatus = "ok" | "verified" | "unchecked" | "needs_review" | "conceptual";

interface ExamQuestion {
  number: number;
  text: string;
  marks: number;
  answer: string;
  solution_steps: string;
  /** نتيجة الفحص الحسابي اللي بيتعمل بعد التوليد. */
  check_status?: CheckStatus;
  check_note?: string;
  figure_note?: string;
}

interface ExamModel {
  label: string;
  questions: ExamQuestion[];
}

interface ExamHeader {
  school: string;
  term: string;
  class_name: string;
  subject: string;
  duration: string;
  date: string;
  extra_lines?: string[];
}

interface ExamCheckStats {
  checked: number;
  passed: number;
  regenerated: number;
  filtered: number;
  unchecked: number;
  conceptual: number;
}

interface GeneratedExams {
  title: string;
  coverage_note?: string;
  header?: ExamHeader;
  models: ExamModel[];
  check_stats?: ExamCheckStats;
}

interface ExamGeneratorProps {
  teacherId: string;
}

type PrintMode = "exams" | "answers" | "all";

const SOURCE_BUCKET = "mark-schemes";
const ACCEPTED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_TEXT_LENGTH = 20000;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** الأسئلة اللي بتتطبع: أي سؤال الفحص الحسابي شافه متناقض ما بينزلش على ورق الطلبة. */
function printableQuestions(model: ExamModel): ExamQuestion[] {
  return model.questions.filter((question) => question.check_status !== "needs_review");
}

function totalMarks(questions: ExamQuestion[]): number {
  return questions.reduce((sum, question) => sum + question.marks, 0);
}

/** سطور الترويسة الزيادة اللي جت من الورقة الأصلية، وبنفصل «انتهت الأسئلة» لآخر الورقة. */
function splitExtraLines(header: ExamHeader | undefined): { top: string[]; end: string[] } {
  const lines = (header?.extra_lines ?? []).map((line) => line.trim()).filter(Boolean);
  const end = lines.filter((line) => /انتهت\s+الأسئلة/.test(line));
  return { top: lines.filter((line) => !end.includes(line)), end };
}

/**
 * سطور خطوات الحل بتتطبع من الشمال لليمين، لأن ده اتجاه المعادلات في الكتب المدرسية
 * المصرية: المتغير الأول على الشمال والأس بيطلع فوق ويمين الأساس. المحاذاة تفضل يمين
 * زي باقي الورقة، والاتجاه بس اللي بيتغير.
 *
 * اتجاه السطر لوحده مش كفاية: لو السطر بيبدأ بحرف عربي، الحرف ده بيسحب المعادلة كلها
 * معاه وبتتقلب مرايا. عشان كده كل مقطع عربي بيتحط جوه bdi اتجاهه rtl، فالكلمات العربية
 * تفضل مقروءة، وترتيب المعادلة نفسها يبقى من الشمال لليمين.
 */
/**
 * تقسيم السطر لمقاطع: الكلمات العربية (حرفين أو أكتر) بتفضل مقطع واحد اتجاهه rtl
 * عشان تفضل مقروءة، وأي حاجة تانية (أرقام، عمليات، ومتغيرات عربية من حرف واحد
 * زي ع و ف و ج و ن) بتفضل في سياق من الشمال لليمين. من غير التفصيلة دي،
 * «2 ج ف» بتتقلب لـ «ج ف 2» و«ع0» بتطلع «0ع».
 */
/** نفس جملة السيرفر: الفاحص مش فاهم السؤال ≠ أرقام السؤال مش متطابقة. */
const UNCHECKED_NOTE = "الفاحص مش فاهم وحدات السؤال، فمقدرناش نتحقق من الحساب.";

export function splitBidiRuns(line: string): Array<{ text: string; rtl: boolean }> {
  const tokens = line.split(/(\s+)/).filter((token) => token.length > 0);
  const runs: Array<{ text: string; rtl: boolean }> = [];
  const isWord = (token: string) => (token.match(/[\u0621-\u064A]/g) ?? []).length >= 2;

  let buffer = "";
  const flush = () => {
    if (!buffer) return;
    runs.push({ text: buffer, rtl: buffer.trim().length > 0 && isWord(buffer) });
    buffer = "";
  };

  for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      if (buffer) buffer += token;
      else runs.push({ text: token, rtl: false });
      continue;
    }

    if (isWord(token)) {
      buffer += token;
      continue;
    }

    flush();
    runs.push({ text: token, rtl: false });
  }

  flush();
  return runs;
}

/**
 * الأس والصفر الصغير في الرموز العربية: «ع²» و«ع0». لو سيبناها حروف عادية،
 * المتصفح بيحط الأس على شمال الحرف لأن الأرقام بعد حرف عربي بتتحرك ناحية الشمال.
 * فبنحوّلها لعناصر sup و sub بعد علامة LRM، فتقع فوق ويمين الأساس زي الكتاب.
 */
function formatSymbols(text: string): string {
  return text.replace(
    /([\u0621-\u064A])(0)?([²³])?/g,
    (match, base: string, zero?: string, sup?: string) => {
      if (!zero && !sup) return match;
      const power = sup === "²" ? "2" : sup === "³" ? "3" : "";
      return `${base}\u200e${zero ? "<sub>0</sub>" : ""}${power ? `<sup>${power}</sup>` : ""}`;
    }
  );
}

function splitSteps(steps: string): string[] {
  // الموديل ساعات بيرجع كل الخطوات في سطر واحد مفصولة بنقطة، فبنفصلها هنا كمان.
  return steps
    .split(/\r?\n|\.\s+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function stepLinesHtml(steps: string): string {
  return splitSteps(steps)
    .map((line) => {
      // كل عنصر في السطر بيبقى صندوق لوحده جوه سطر flex اتجاهه من الشمال لليمين،
      // فترتيب العناصر بيتحدد بالترتيب المنطقي مش بخوارزمية bidi.
      const cells = splitBidiRuns(escapeHtml(line))
        .filter((run) => run.text.trim().length > 0)
        .map((run) => {
          const text = formatSymbols(toPrintSuperscript(run.text));
          return run.rtl ? `<span dir="rtl">${text}</span>` : `<span>${text}</span>`;
        })
        .join("");
      return `<div class="step">${cells}</div>`;
    })
    .join("");
}

/**
 * سطر ترويسة الورقة المطبوعة، بنفس ترتيب ورقة المدرسة:
 * المدرسة فوق في النص، وبعدها الصف والمادة، وبعدها الزمن والتاريخ والدرجة الكلية.
 * أي حقل مش موجود في الأصل ما بيطبعش خالص، عشان ما يظهرش على الورق كلام مخترع.
 */
function buildPaperHead(
  header: ExamHeader | undefined,
  title: string,
  label: string,
  marks: number,
  options: { answerKey?: boolean } = {}
): string {
  const school = header?.school?.trim() ?? "";
  const term = header?.term?.trim() ?? "";
  const className = header?.class_name?.trim() ?? "";
  const subject = header?.subject?.trim() ?? "";
  const duration = header?.duration?.trim() ?? "";
  const date = header?.date?.trim() ?? "";

  const metaLine = [
    `النموذج (${escapeHtml(label)})`,
    duration ? `الزمن: ${escapeHtml(duration)}` : "",
    `الدرجة الكلية: ${marks}`,
    date ? `التاريخ: ${escapeHtml(date)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  if (options.answerKey) {
    return `<header class="head">
          <h1>نموذج الإجابة - ${title}</h1>
          <p>${metaLine}</p>
        </header>`;
  }

  const classLine = [className, subject]
    .filter(Boolean)
    .map((part) => `<span>${escapeHtml(part)}</span>`)
    .join("<span class=\"sep\">|</span>");

  return `<header class="head">
          ${school ? `<div class="school">${escapeHtml(school)}</div>` : ""}
          ${term ? `<div class="term">${escapeHtml(term)}</div>` : ""}
          ${classLine ? `<div class="meta">${classLine}</div>` : ""}
          <h1>${title}</h1>
          <p>${metaLine}</p>
          <div class="fields"><span>الاسم: ....................................</span><span>الفصل: ....................</span><span>الدرجة: ........ / ${marks}</span></div>
        </header>`;
}

function buildPrintHtml(exams: GeneratedExams, mode: PrintMode): string {
  const title = escapeHtml(exams.title || "امتحان");

  const { top: extraTop, end: extraEnd } = splitExtraLines(exams.header);

  const examPages = exams.models
    .map((model) => {
      const printable = printableQuestions(model);
      const questions = printable
        .map(
          (q, index) => `
        <div class="q">
          <div class="q-head">
            <span class="q-num">السؤال ${index + 1}</span>
            <span class="q-marks"><bdi dir="ltr">(${q.marks} درجة)</bdi></span>
          </div>
          <div class="q-text">${toPrintSuperscript(escapeHtml(q.text))}</div>
        </div>`
        )
        .join("");

      return `
      <section class="page">
        ${buildPaperHead(exams.header, title, model.label, totalMarks(printable))}
        ${extraTop.length ? `<div class="extra">${extraTop.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}</div>` : ""}
        ${questions}
        ${extraEnd.length ? `<div class="end">${extraEnd.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}</div>` : ""}
      </section>`;
    })
    .join("");

  const answerPages = exams.models
    .map((model) => {
      const printable = printableQuestions(model);
      const excluded = model.questions.filter((q) => q.check_status === "needs_review");
      const answers = printable
        .map(
          (q, index) => `
        <div class="q">
          <div class="q-head">
            <span class="q-num">السؤال ${index + 1}</span>
            <span class="q-marks"><bdi dir="ltr">(${q.marks} درجة)</bdi></span>
          </div>
          <div class="ans"><strong>الإجابة:</strong> ${toPrintSuperscript(escapeHtml(q.answer))}</div>
          ${
            q.solution_steps.trim()
              ? `<div class="steps"><strong>خطوات الحل:</strong>${stepLinesHtml(q.solution_steps)}</div>`
              : ""
          }
        </div>`
        )
        .join("");

      return `
      <section class="page">
        ${buildPaperHead(exams.header, title, model.label, totalMarks(printable), { answerKey: true })}
        ${answers}
        ${
          excluded.length
            ? `<p class="excluded">ملاحظة للمدرس: السؤال ${excluded
                .map((q) => q.number)
                .join(" و")} مستبعد من الورقة لأن الفحص الحسابي لقى تناقض في حله.</p>`
            : ""
        }
      </section>`;
    })
    .join("");

  const body =
    mode === "exams" ? examPages : mode === "answers" ? answerPages : examPages + answerPages;

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  /* الورق في مصر A4، وبدون السطر ده المتصفح بيطبع Letter فيتقص الكشف. */
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; font-family: "IBM Plex Sans Arabic", Rubik, Arial, sans-serif; color: ${PRINT_TOKENS.ink}; line-height: 1.8; }
  .page { page-break-after: always; break-after: page; padding: 8px 4px; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .head { border-bottom: 2px solid ${PRINT_TOKENS.brand}; padding-bottom: 8px; margin-bottom: 14px; }
  .head h1 { margin: 0; font-size: 20px; color: ${PRINT_TOKENS.brandDeep}; }
  .head p { margin: 2px 0 0; font-size: 13px; color: ${PRINT_TOKENS.body}; }
  .head .school { text-align: center; font-size: 15px; font-weight: 700; color: ${PRINT_TOKENS.ink}; }
  .head .term { text-align: center; font-size: 13px; color: ${PRINT_TOKENS.body}; margin-top: 1px; }
  .head .meta { display: flex; justify-content: center; gap: 8px; font-size: 13px; color: ${PRINT_TOKENS.body}; margin-top: 2px; }
  .head .meta .sep { color: ${PRINT_TOKENS.faint}; }
  .fields { display: flex; justify-content: space-between; gap: 8px; margin-top: 10px; font-size: 13px; }
  .q { margin-bottom: 14px; break-inside: avoid; page-break-inside: avoid; }
  .q-head { display: flex; gap: 8px; align-items: baseline; font-weight: 700; }
  .q-num { color: ${PRINT_TOKENS.brandDeep}; }
  .q-marks { font-size: 12px; color: ${PRINT_TOKENS.muted}; font-weight: 600; }
  .q-text, .ans { white-space: pre-wrap; unicode-bidi: plaintext; font-size: 14px; margin-top: 2px; }
  .steps { color: ${PRINT_TOKENS.body}; font-size: 14px; margin-top: 2px; }
  .extra { margin: 0 0 12px; font-size: 13px; color: ${PRINT_TOKENS.body}; }
  .end { margin-top: 18px; text-align: center; font-size: 13px; font-weight: 700; color: ${PRINT_TOKENS.body}; }
  .excluded { margin-top: 14px; font-size: 12px; color: ${PRINT_TOKENS.danger}; }
  /* المعادلة من الشمال لليمين حتى لو أول حرف فيها عربي، زي الكتب المدرسية. */
  /* كل سطر معادلة سطر flex من الشمال لليمين، وكل عنصر صندوق لوحده،
     فمفيش bidi بيقلب ترتيب المعادلة. المحاذاة يمين زي باقي الورقة. */
  .steps .step { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.32em; direction: ltr; }
  .steps .step > span { white-space: pre; }
  .steps .step sup, .steps .step sub { font-size: 70%; line-height: 0; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
${body}
<script>
  window.addEventListener("load", function () { setTimeout(function () { window.print(); }, 300); });
</script>
</body>
</html>`;
}

async function readError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return friendlyClientError(body.error, fallback);
}

export default function ExamGenerator({ teacherId }: ExamGeneratorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sourceText, setSourceText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState<"upload" | "generate" | "verify" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exams, setExams] = useState<GeneratedExams | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [showAnswers, setShowAnswers] = useState(false);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;

    if (!(picked.type in ACCEPTED_TYPES)) {
      setError("صيغة الملف مش مدعومة. الصيغ اللي بنقبلها: JPG, PNG, WEBP, PDF.");
      return;
    }
    if (picked.size > MAX_FILE_SIZE) {
      setError("حجم الملف أكبر من 10 ميجابايت.");
      return;
    }
    setFile(picked);
  }

  async function handleGenerate() {
    setError(null);

    const text = sourceText.trim();
    if (!text && !file) {
      setError("أدخل نص الامتحان أو ارفع صورته.");
      return;
    }
    if (text.length > MAX_TEXT_LENGTH) {
      setError("نص الامتحان طويل جدًا (الحد الأقصى 20000 حرف).");
      return;
    }

    setLoading(true);
    setExams(null);

    try {
      let sourcePath: string | undefined;

      if (file) {
        setStage("upload");
        const extension = ACCEPTED_TYPES[file.type] ?? "jpg";
        sourcePath = `${teacherId}/exam-sources/${crypto.randomUUID()}.${extension}`;

        const supabase = createClient();
        const { error: uploadError } = await supabase.storage
          .from(SOURCE_BUCKET)
          .upload(sourcePath, file, { contentType: file.type, upsert: false });

        if (uploadError) {
          setError("مقدرناش نرفع ملف الامتحان. جرّب تاني.");
          return;
        }
      }

      setStage("generate");
      const response = await fetch("/api/ai/generate-exam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(text ? { source_text: text } : {}),
          ...(sourcePath ? { source_file_path: sourcePath } : {}),
          models_count: 3,
        }),
      });

      if (!response.ok) {
        setError(await readError(response, "مقدرناش نطلّع النماذج. جرّب تاني."));
        return;
      }

      const body = (await response.json()) as { exams?: GeneratedExams };
      if (!body.exams || body.exams.models.length === 0) {
        setError("النظام مرجّعش نماذج. جرّب تاني.");
        return;
      }

      setExams(body.exams);
      setActiveIndex(0);
      setShowAnswers(false);

      const needsRepair = body.exams.models.some((model) =>
        model.questions.some((question) => question.check_status === "needs_review")
      );

      if (needsRepair) {
        const repaired = await repairFlaggedQuestions(body.exams, sourcePath, text);
        setExams(repaired);
      }
    } catch {
      setError("مفيش اتصال. اتأكد من النت وجرّب تاني.");
    } finally {
      setLoading(false);
      setStage(null);
    }
  }

  /**
   * الأسئلة اللي الفحص الحسابي علّمها «محتاج مراجعة» بتترجع للموديل سؤال سؤال
   * (مرتين كتير)، وكل نسخة بتتفحص تاني هنا في المتصفح بنفس الفحص. اللي يفضل غلط
   * بيفضل معلّم وما بيتطبعش.
   */
  async function repairFlaggedQuestions(
    initial: GeneratedExams,
    sourcePath: string | undefined,
    text: string
  ): Promise<GeneratedExams> {
    const models = initial.models.map((model) => ({
      ...model,
      questions: model.questions.map((question) => ({ ...question })),
    }));
    const stats: ExamCheckStats = {
      checked: initial.check_stats?.checked ?? 0,
      passed: initial.check_stats?.passed ?? 0,
      regenerated: initial.check_stats?.regenerated ?? 0,
      filtered: initial.check_stats?.filtered ?? 0,
      unchecked: initial.check_stats?.unchecked ?? 0,
      conceptual: initial.check_stats?.conceptual ?? 0,
    };

    for (const model of models) {
      for (let index = 0; index < model.questions.length; index += 1) {
        const before = model.questions[index];
        let question = before;

        for (let attempt = 0; attempt < 2 && question.check_status === "needs_review"; attempt += 1) {
          setStage("verify");
          try {
            const response = await fetch("/api/ai/repair-exam-question", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...(text ? { source_text: text } : {}),
                ...(sourcePath ? { source_file_path: sourcePath } : {}),
                label: model.label,
                problem: question.check_note ?? "",
                question: {
                  number: question.number,
                  text: question.text,
                  marks: question.marks,
                  answer: question.answer,
                  solution_steps: question.solution_steps,
                },
              }),
            });

            if (!response.ok) break;

            const body = (await response.json()) as { question?: ExamQuestion };
            if (!body.question) break;

            stats.regenerated += 1;
            const check = checkQuestion(body.question);
            question = {
              ...body.question,
              check_status: check.status === "mismatch" ? "needs_review" : check.status,
              check_note:
                check.status === "mismatch"
                  ? check.note
                  : check.status === "unchecked"
                    ? UNCHECKED_NOTE
                    : "",
            };
          } catch {
            break;
          }
        }

        if (before.check_status === "needs_review" && question.check_status !== "needs_review") {
          stats.filtered = Math.max(0, stats.filtered - 1);
          if (question.check_status === "ok") stats.passed += 1;
          else if (question.check_status === "conceptual") stats.conceptual += 1;
          else stats.unchecked += 1;
        }

        model.questions[index] = question;
      }
    }

    return { ...initial, models, check_stats: stats };
  }

  function handlePrint(mode: PrintMode) {
    if (!exams) return;
    const printWindow = window.open("", "_blank", "width=900,height=700");
    if (!printWindow) {
      setError("المتصفح منع فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة.");
      return;
    }
    printWindow.document.open();
    printWindow.document.write(buildPrintHtml(exams, mode));
    printWindow.document.close();
  }

  const activeModel = exams?.models[activeIndex];
  const flagged = activeModel
    ? activeModel.questions.filter((question) => question.check_status === "needs_review")
    : [];
  const headerParts = exams?.header
    ? [
        exams.header.school,
        exams.header.term,
        exams.header.class_name,
        exams.header.subject,
        exams.header.duration ? `الزمن: ${exams.header.duration}` : "",
        exams.header.date ? `التاريخ: ${exams.header.date}` : "",
      ]
        .map((part) => part?.trim())
        .filter((part): part is string => Boolean(part))
    : [];

  return (
    <div className="space-y-5">
      <SectionCard title="الامتحان الأصلي" subtitle="اكتب نص الامتحان، أو ارفع صورة/ملف PDF له، أو استخدم الاثنين معًا" icon="book" tone="amber" ariaLabel="مصدر الامتحان" bodyClassName="p-4 sm:p-5">
        <div className="space-y-4">
          <div>
            <label htmlFor="exam-source-text" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
              نص الامتحان
            </label>
            <textarea
              id="exam-source-text"
              rows={7}
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 resize-y"
              placeholder="الصق أسئلة الامتحان هنا مع درجة كل سؤال..."
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              disabled={loading}
            />
            <p className="mt-1 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
              <span dir="ltr">
                {formatNumber(sourceText.length)} / {formatNumber(MAX_TEXT_LENGTH)}
              </span>{" "}
              حرف
            </p>
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">صورة أو ملف الامتحان (اختياري)</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="sr-only"
              onChange={handleFileChange}
              disabled={loading}
            />
            {file ? (
              <div className="flex items-center gap-3 rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3 py-2">
                <DemoIcon name="doc" size={18} className="shrink-0 text-[light-dark(#1457e6,#8db4ff)]" aria-hidden="true" />
                <span dir="ltr" className="min-w-0 flex-1 truncate text-left text-sm text-[light-dark(#0a1e46,#f2f6ff)]">
                  {file.name}
                </span>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  disabled={loading}
                  aria-label="حذف الملف"
                  className="flex size-11 items-center justify-center rounded-[12px] text-[light-dark(#5d6d8c,#a9b8d2)] hover:bg-danger-50 hover:text-danger-700"
                >
                  <DemoIcon name="trash" size={16} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-[light-dark(#cbd6ea,#3a5480)] bg-[light-dark(#ffffff,#131e33)] px-4 py-6 text-[light-dark(#334155,#c3d2ea)] transition-colors hover:border-[#1457e6] hover:text-[light-dark(#0d43b8,#9dc2ff)]"
              >
                <DemoIcon name="image" size={26} aria-hidden="true" />
                <span className="text-sm font-semibold">دوس ترفع صورة أو PDF</span>
                <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">JPG / PNG / WEBP / PDF — حتى 10 ميجابايت</span>
                {/* الورقة الطويلة بتاخد وقت أطول من سقف الطلب: 9 أسئلة قيست على
                    105 ثانية، فاللي أطول بيتقّسم قبل الرفع بدل ما يستنى ويقع. */}
                <span className="text-xs font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]">
                  الورقة لحد 9 أسئلة في المرة. لو أطول، قسّمها على جزئين وارفع كل جزء لوحده.
                </span>
              </button>
            )}
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]"
            >
              <DemoIcon name="alert" size={16} className="shrink-0" aria-hidden="true" />
              <span className="flex-1">{error}</span>
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={loading}
                className="nz-ghost-btn shrink-0 px-2.5 py-1.5 text-xs"
              >
                <DemoIcon name="restart" size={14} aria-hidden="true" />
                جرّب تاني
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={loading}
            className="nz-btn nz-sm w-full py-3 sm:w-auto sm:px-8"
          >
            {loading ? (
              <>
                <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" />
                {stage === "upload"
                  ? "بيرفع الملف..."
                  : stage === "verify"
                    ? "بنراجع حسابات الأسئلة..."
                    : "بنطلّع النماذج (ممكن ياخد دقيقة)..."}
              </>
            ) : (
              <>
                <DemoIcon name="spark" size={16} aria-hidden="true" />
                توليد 3 نماذج موازية
              </>
            )}
          </button>
        </div>
      </SectionCard>

      {exams && activeModel ? (
        <SectionCard
          title={exams.title || "النماذج الموازية"}
          subtitle="راجع الأسئلة والإجابات جيدًا قبل الطباعة، فالنماذج مولَّدة آليًا"
          icon="fileStack"
          tone="blue"
          ariaLabel="النماذج الناتجة"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="nz-ghost-btn px-3 py-2" onClick={() => handlePrint("exams")}>
                <DemoIcon name="printer" size={16} aria-hidden="true" />
                طباعة الأسئلة
              </button>
              <button type="button" className="nz-ghost-btn px-3 py-2" onClick={() => handlePrint("answers")}>
                <DemoIcon name="printer" size={16} aria-hidden="true" />
                طباعة الإجابات
              </button>
              <button type="button" className="nz-btn nz-sm px-3 py-2" onClick={() => handlePrint("all")}>
                <DemoIcon name="printer" size={16} aria-hidden="true" />
                طباعة الكل
              </button>
            </div>
          }
        >

          {exams.coverage_note?.trim() ? (
            <p
              role="status"
              className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3ddae,#6b5218)] bg-[light-dark(#fff8ec,#2a2110)] text-[light-dark(#92600d,#f2c169)] rounded-none border-x-0 px-5"
            >
              <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{exams.coverage_note}</span>
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[light-dark(#e2e8f4,#263453)] px-5 py-3">
            <div role="tablist" aria-label="النماذج" className="nz-seg-tabs overflow-x-auto">
              {exams.models.map((model, index) => (
                <button
                  key={`${model.label}-${index}`}
                  type="button"
                  role="tab"
                  aria-selected={index === activeIndex}
                  onClick={() => setActiveIndex(index)}
                  className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]"
                >
                  نموذج {model.label}
                </button>
              ))}
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
              <input
                type="checkbox"
                checked={showAnswers}
                onChange={(e) => setShowAnswers(e.target.checked)}
                className="h-4 w-4 accent-[#1457e6]"
              />
              إظهار الإجابات
            </label>
          </div>

          <div className="space-y-4 p-5">
            {headerParts.length ? (
              <p className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#edf1f8,#1b2947)] px-3 py-2 text-sm text-[light-dark(#334155,#c3d2ea)]">
                <span className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">ترويسة الورقة: </span>
                {headerParts.join(" · ")}
              </p>
            ) : null}

            {flagged.length ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)] flex-col"
              >
                <p className="font-semibold">
                  {flagged.length === 1
                    ? "سؤال واحد مستبعد من الطباعة لحد ما يتراجع:"
                    : `${formatNumber(flagged.length)} أسئلة مستبعدة من الطباعة لحد ما تتراجع:`}
                </p>
                <ul className="mt-1 list-inside list-disc">
                  {flagged.map((question) => (
                    <li key={question.number}>
                      السؤال {formatNumber(question.number)}: مستبعد لحد ما يتراجع
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {exams ? (
              <p className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                {formatExamCheckLine(
                  statsFromQuestions(
                    exams.models.flatMap((model) => model.questions),
                    exams.check_stats?.regenerated ?? 0
                  )
                )}
              </p>
            ) : null}

            <p className="text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
              الدرجة الكلية للنموذج: {formatNumber(totalMarks(printableQuestions(activeModel)))}
            </p>

            {/* الأسئلة اللي الفحص ما قدرش يتحقق منها بتفضل في الورقة (مش مثبت إنها
                غلط)، فالسطر بيقول للمدرس بصراحة إنها محتاجة عينه قبل الطباعة. */}
            {activeModel.questions.some((question) => question.check_status === "unchecked") ? (
              <p className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3ddae,#6b5218)] bg-[light-dark(#fff8ec,#2a2110)] text-[light-dark(#92600d,#f2c169)] text-xs leading-6">
                فيه أسئلة في النموذج ده الفحص الحسابي ما قدرش يتحقق من أرقامها، وهي مطبوعة
                بدرجاتها. راجعها قبل ما تطبع.
              </p>
            ) : null}

            {activeModel.questions.map((question) => (
              <article
                key={question.number}
                className={cn(
                  "rounded-[12px] border bg-[light-dark(#ffffff,#131e33)] p-4",
                  question.check_status === "needs_review" ? "border-danger-100" : "border-[light-dark(#e2e8f4,#263453)]"
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-bold text-[light-dark(#0d43b8,#9dc2ff)]">
                    السؤال {formatNumber(question.number)}
                  </h3>
                  <span className="flex items-center gap-2">
                    {question.check_status === "needs_review" ? (
                      <StatusPill tone="danger">محتاج مراجعة — مش هيتطبع</StatusPill>
                    ) : null}
                    {question.check_status === "verified" ? (
                      <StatusPill tone="success">متحقق — حلّه فاحص تاني وطابق</StatusPill>
                    ) : null}
                    {question.check_status === "conceptual" ? (
                      <StatusPill tone="amber">متحققش — مفيش فحص على السؤال ده</StatusPill>
                    ) : null}
                    {question.check_status === "unchecked" ? (
                      <StatusPill tone="amber">مش متحقق حسابيًا — راجعه قبل الطباعة</StatusPill>
                    ) : null}
                    <StatusPill tone="blue" dot={false}>{formatNumber(question.marks)} درجة</StatusPill>
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-[light-dark(#0a1e46,#f2f6ff)] [unicode-bidi:plaintext]">{superscript(question.text)}</p>

                {question.figure_note ? (
                  <p className="mt-2 rounded-[12px] bg-[light-dark(#edf1f8,#1b2947)] px-3 py-2 text-xs leading-6 text-[light-dark(#334155,#c3d2ea)]">
                    شكل: {question.figure_note}
                  </p>
                ) : null}

                {/* السبب بيتقال جنب كل سؤال، مش في قايمة المستبعد بس: المدرس
                    لازم يعرف السؤال ده مش متحقق ليه من غير ما يدوّر. */}
                {null}

                {showAnswers ? (
                  <div className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)] mt-3 flex-col">
                    <p className="whitespace-pre-wrap text-success-700 [unicode-bidi:plaintext]">
                      <strong>الإجابة:</strong> {superscript(question.answer)}
                    </p>
                    {question.solution_steps.trim() ? (
                      <div className="whitespace-pre-wrap text-[light-dark(#334155,#c3d2ea)]">
                        <strong>خطوات الحل:</strong>
                        {splitSteps(question.solution_steps).map((line, index) => (
                            <div
                              key={index}
                              dir="ltr"
                              className="flex flex-wrap justify-end gap-[0.32em] text-right"
                            >
                              {splitBidiRuns(line)
                                .filter((run) => run.text.trim().length > 0)
                                .map((run, runIndex) => (
                                  <span key={runIndex} dir={run.rtl ? "rtl" : undefined}>
                                    {superscript(run.text)}
                                  </span>
                                ))}
                            </div>
                          ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
        }
