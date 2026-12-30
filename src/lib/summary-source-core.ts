import { normalizeSubjectName } from "./student-personalization-core";
import { contentWords } from "./summary-traceability";
import {
  otherSubjectMention,
  subjectKeyOf,
  teacherSubjectLabel,
} from "./teacher-subject-lock-core";
import { subjectLabel } from "./utils";

/**
 * مصدر الملخص — منطق نقي قابل للاختبار.
 *
 * القاعدة الجديدة: اسم الموضوع وحده كافٍ لتوليد فوري للمدرس والطالب،
 * ورفع ملف أو لصق نص اختياري لا إلزامي. لكن المصدر لا يختفي: كل ملخص
 * موسوم صراحة بواحد من أربعة — موضوع فقط / نص / ملف / بنك — في قاعدة
 * البيانات وفي كل شاشة تعرضه، عشان القارئ يعرف الملخص اتبنى على إيه
 * بالظبط ومايقراش ملخص «موضوع فقط» على إنه من مذكرته أو كتابه.
 *
 * «بنك» معناها إن التوليد اتأرّض بمادة موثّقة من بنك أسئلة نظملي
 * (أسئلة وشروح من مصادر مسموح بخدمتها) قبل ما يروح للنموذج؛ لو البنك
 * مفيهوش مادة كفاية عن الموضوع، الوسم يفضل «موضوع فقط» بصراحة.
 */
export type SummarySourceKind = "topic" | "text" | "file" | "material" | "bank";

/** وسم المصدر كما يُقرأ على الشاشة — تعريف واحد لكل الأسطح. */
export function summarySourceLabel(kind: string): string {
  switch (kind) {
    case "topic":
      return "موضوع فقط";
    case "text":
      return "من نص لصقته";
    case "file":
    case "material":
      return "من ملف";
    case "bank":
      return "من بنك أسئلة نظملي";
    default:
      return kind;
  }
}

/**
 * قفل مادة المدرس: ملخصاته في مادته المختارة فقط، واجهة وخادمًا.
 * الطلب يقدر يبعت المادة أو يسيبها فاضية (تتاخد من ملفه)، لكن أي مادة
 * تانية — مهما اتبعتت من واجهة معدّلة — تترفض. المطابقة متسامحة في
 * الصياغة («فيزياء» و«الفيزياء» و«physics» واحد) وصارمة في المادة نفسها.
 * مدرس بلا مادة مختارة أصلًا: مفيش مادة نقفل عليها، فيترفض لحد ما يحددها.
 */
export type TeacherSubjectLock =
  | { allowed: true; subject: string }
  | { allowed: false; reason: "missing" | "mismatch"; subject: string };

export function teacherSubjectLock(
  teacherSubject: string | null | undefined,
  requestedSubject: string | null | undefined
): TeacherSubjectLock {
  const subject = subjectLabel(teacherSubject);
  if (!subject) return { allowed: false, reason: "missing", subject: "" };
  const requested = subjectLabel(requestedSubject);
  if (!requested) return { allowed: true, subject };
  const same =
    normalizeSubjectName(requested) === normalizeSubjectName(subject);
  return same
    ? { allowed: true, subject }
    : { allowed: false, reason: "mismatch", subject };
}

/** رسالة محترمة وواضحة لما مدرس يطلب ملخصًا خارج مادته المسجلة. */
export function teacherSummarySubjectMessage(
  teacherSubject: string | null | undefined,
  requestedSubject?: string | null
): string {
  const own = teacherSubjectLabel(teacherSubject) || subjectLabel(teacherSubject);
  const requested = requestedSubject?.trim();
  return requested && subjectKeyOf(requested) !== subjectKeyOf(own)
    ? `معلش، قسم الملخصات مقفول على مادتك بس. حسابك مسجل على ${own}، فمش هينفع نعمل ملخص ${requested} من هنا. اكتب موضوعًا من ${own} وهنجهزه لك على طول.`
    : `معلش، قسم الملخصات مقفول على مادتك بس. حسابك مسجل على ${own}، فاكتب موضوعًا من ${own} وهنجهزه لك على طول.`;
}

/**
 * حقل المادة وحده مش كفاية: الموضوع أو النص الحر ممكن يطلب مادة تانية
 * صراحة («ملخص كيمياء» من مدرس رياضيات). أي ذكر صريح لمادة غير مادته
 * يترفض قبل الحصة والتوليد، في الواجهة والخادم بنفس القاعدة والرسالة.
 */
export function teacherSummaryTextViolation(
  teacherSubject: string | null | undefined,
  text: string | null | undefined
): string | null {
  const other = otherSubjectMention(teacherSubject, text);
  return other ? teacherSummarySubjectMessage(teacherSubject, other) : null;
}

/** هل صف ملخص محفوظ يخص مادة المدرس الحالية فعلًا؟ */
export function teacherSummaryBelongsToSubject(
  teacherSubject: string | null | undefined,
  summarySubject: string | null | undefined
): boolean {
  const ownKey = subjectKeyOf(teacherSubject);
  return Boolean(ownKey && ownKey === subjectKeyOf(summarySubject));
}

/**
 * اسم المادة كما هو في منهج الطالب: الطلب بيبعت اسمًا، والخادم يرجّع
 * الاسم المرجعي من قائمة مواد منهجه نفسها (أو null لو برّه المنهج)،
 * فالملخص والبنك بيشتغلوا على الاسم الموثّق مش على صياغة العميل.
 */
export function canonicalCurriculumSubject(
  curriculumSubjects: readonly { name: string }[],
  requestedSubject: string
): string | null {
  const requested = requestedSubject.trim();
  const exact = curriculumSubjects.find((item) => item.name === requested);
  if (exact) return exact.name;
  const normalized = normalizeSubjectName(requested);
  const loose = curriculumSubjects.find(
    (item) => normalizeSubjectName(item.name) === normalized
  );
  return loose?.name ?? null;
}

/* ------------------------------------------------------------------ */
/* تأريض «موضوع فقط» بمادة البنك الموثّقة                               */
/* ------------------------------------------------------------------ */

export interface BankGroundRow {
  topic: string | null;
  question: string | null;
  explanation: string | null;
  model_answer: string | null;
  source_book: string | null;
}

export interface BankGrounding {
  /** مادة التأريض اللي تروح للنموذج مع اسم الموضوع. */
  text: string;
  /** كم سؤال موثّق اتبنى عليه التأريض فعلًا. */
  used: number;
  /** أسماء مصادر البنك اللي جت منها الصفوف المستخدمة. */
  sources: string[];
}

/** أقل مادة شرح نقبلها عشان نسمي المصدر «بنك» بصدق. */
const MIN_BANK_ROWS = 2;
const MIN_BANK_EXPLANATION_CHARS = 250;
const MAX_BANK_ROWS = 12;
const MAX_EXCERPT_CHARS = 700;

/** كلمات الموضوع المعنوية للمطابقة والترتيب. */
export function summaryTopicWords(topic: string): string[] {
  return [...new Set(contentWords(topic))].slice(0, 8);
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}…`;
}

/**
 * يبني مادة التأريض من صفوف بنك راجعة من الاستعلام (المصفّاة أصلًا
 * بالمصدر الموثّق وحالة الإجابة ونطاق الطالب في طبقة الاستعلام).
 * الصف اللي مالوش صلة لفظية بالموضوع بيخرج، ولو المادة الباقية رقيقة
 * بيرجع null فيتوسم الملخص «موضوع فقط» بدل ادعاء تأريض مش موجود.
 */
export function buildBankGrounding(
  topic: string,
  rows: readonly BankGroundRow[],
  maxChars = 6000
): BankGrounding | null {
  const words = summaryTopicWords(topic);
  if (words.length === 0) return null;

  const scored = rows
    .map((row) => {
      const topicWords = new Set(contentWords(row.topic ?? ""));
      const allWords = new Set(
        contentWords(
          `${row.topic ?? ""} ${row.question ?? ""} ${row.explanation ?? ""} ${row.model_answer ?? ""}`
        )
      );
      const topicHits = words.filter((word) => topicWords.has(word)).length;
      const hits = words.filter((word) => allWords.has(word)).length;
      return { row, topicHits, hits };
    })
    // صلة حقيقية: كلمة من الموضوع في تصنيف الصف نفسه، أو كلمتين في
    // مجمل الصف — كلمة واحدة عابرة في سؤال طويل مش تأريض.
    .filter((entry) => entry.topicHits >= 1 || entry.hits >= 2)
    .sort((a, b) => b.topicHits - a.topicHits || b.hits - a.hits);

  const seenQuestions = new Set<string>();
  const picked: BankGroundRow[] = [];
  let explanationChars = 0;
  for (const { row } of scored) {
    const questionKey = contentWords(row.question ?? "").join(" ");
    if (questionKey && seenQuestions.has(questionKey)) continue;
    if (questionKey) seenQuestions.add(questionKey);
    picked.push(row);
    explanationChars += (row.explanation ?? row.model_answer ?? "").trim()
      .length;
    if (picked.length >= MAX_BANK_ROWS) break;
  }

  if (picked.length < MIN_BANK_ROWS) return null;
  if (explanationChars < MIN_BANK_EXPLANATION_CHARS) return null;

  const sources = [
    ...new Set(
      picked
        .map((row) => (row.source_book ?? "").trim())
        .filter(Boolean)
    ),
  ];

  const parts: string[] = [];
  let total = 0;
  for (const row of picked) {
    const lines = [
      row.topic?.trim() ? `تصنيف البنك: ${row.topic.trim()}` : "",
      row.question?.trim() ? `سؤال: ${clip(row.question, MAX_EXCERPT_CHARS)}` : "",
      row.explanation?.trim()
        ? `شرح موثّق: ${clip(row.explanation, MAX_EXCERPT_CHARS)}`
        : row.model_answer?.trim()
          ? `إجابة نموذجية: ${clip(row.model_answer, MAX_EXCERPT_CHARS)}`
          : "",
    ].filter(Boolean);
    const excerpt = lines.join("\n");
    if (!excerpt) continue;
    if (total + excerpt.length > maxChars && parts.length >= MIN_BANK_ROWS) {
      break;
    }
    parts.push(excerpt);
    total += excerpt.length;
  }

  if (parts.length < MIN_BANK_ROWS) return null;
  return { text: parts.join("\n---\n"), used: parts.length, sources };
}
