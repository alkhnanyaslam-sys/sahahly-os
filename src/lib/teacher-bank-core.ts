/**
 * قفل مادة المدرس في بنك الأسئلة — منطق نقي بلا قاعدة بيانات.
 *
 * قاعدة إسلام: «مدرس اختار مادة مفيش غير المادة دي بس جوه». المادة
 * بتتقرا من صف المدرس نفسه (teachers.subject) وتتحوّل لاسمها القانوني،
 * وأي طلب لمادة تانية بيترفض 403 خادمًا، وأي مادة تانية مش بتظهر
 * واجهة أصلًا. الوحدة دي هي الحكم الواحد اللي الواجهة والخادم
 * بيشاركوه: قفل المادة، تسمية الجزئيات المنهجية النظيفة (بلا أسماء
 * مصادر ولا نماذج)، تجميعها ودمجها، ومطابقة النص الحر اللي المدرس
 * بيكتب فيه عاوز الاختبار على إيه بالظبط بجزئيات مادته هو بس.
 */
import { SUBJECTS, canonicalSubject } from "@/config/subjects";

export interface TeacherBankScope {
  /** رقم الصف الثانوي 1/2/3 — دايمًا معروف، مفيش خلط صفوف. */
  grade: number;
  /** 'general' | 'baccalaureate' */
  system: string;
  /** اسم الشعبة أو null = مشترك/كل الشعب (صفوف بلا شعبة بس + المشترك). */
  track: string | null;
}

export const GRADE_LABELS: Record<number, string> = {
  1: "الأول الثانوي",
  2: "الثاني الثانوي",
  3: "الثالث الثانوي",
};

export const SYSTEM_LABELS: Record<string, string> = {
  general: "التعليم العام",
  baccalaureate: "البكالوريا المصرية",
};

/** الشعب اللي المدرس بيختار منها؛ القيمة الفاضية = مشترك بلا شعبة محددة. */
export const TRACK_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "مشترك / كل الشعب" },
  { value: "علمي", label: "علمي" },
  { value: "علمي علوم", label: "علمي علوم" },
  { value: "علمي رياضة", label: "علمي رياضة" },
  { value: "أدبي", label: "أدبي" },
  { value: "الطب وعلوم الحياة", label: "الطب وعلوم الحياة" },
  { value: "الهندسة وعلوم الحاسب", label: "الهندسة وعلوم الحاسب" },
  { value: "الآداب والفنون", label: "الآداب والفنون" },
  { value: "الأعمال", label: "الأعمال" },
];

/**
 * مادة المدرس المقفولة من القيمة المخزنة في حسابه. الاسم الإنجليزي
 * أو المرادف بيتحوّل لقانوني، وأي قيمة مش مادة معروفة في القايمة
 * القانونية بترجع null — القفل بيقفل (fail-closed) بدل ما يفتح
 * البنك كله على اسم غلط.
 */
export function lockedSubjectOf(raw: string | null | undefined): string | null {
  const canonical = canonicalSubject(String(raw ?? ""));
  return (SUBJECTS as readonly string[]).includes(canonical) ? canonical : null;
}

/** هل المادة المطلوبة في الطلب هي مادة المدرس نفسها؟ الغياب = مادته. */
export function subjectRequestAllowed(
  lockedSubject: string,
  requested: string | null | undefined
): boolean {
  const wanted = String(requested ?? "").trim();
  if (!wanted) return true;
  return canonicalSubject(wanted) === lockedSubject;
}

/**
 * نطاق صف/نظام/شعبة من مدخلات الطلب. الغياب له افتراضي معلن
 * (تالتة/عام/مشترك) فمفيش طلب بلا نطاق يخلط الصفوف، والقيمة
 * الغلط الصريحة بترجع null عشان المسار يرفضها بدل ما يخمّن.
 */
export function parseTeacherBankScope(input: {
  grade?: unknown;
  system?: unknown;
  track?: unknown;
}): TeacherBankScope | null {
  let grade = 3;
  if (input.grade !== undefined && input.grade !== null && input.grade !== "") {
    grade = Number(input.grade);
    if (!Number.isInteger(grade) || grade < 1 || grade > 3) return null;
  }
  let system = "general";
  if (input.system !== undefined && input.system !== null && input.system !== "") {
    system = String(input.system).trim();
    if (system !== "general" && system !== "baccalaureate") return null;
  }
  const trackRaw = String(input.track ?? "").trim();
  if (trackRaw.length > 80) return null;
  return { grade, system, track: trackRaw || null };
}

export function scopeLabel(scope: TeacherBankScope): string {
  const parts = [GRADE_LABELS[scope.grade] ?? `الصف ${scope.grade}`, SYSTEM_LABELS[scope.system] ?? scope.system];
  if (scope.track) parts.push(scope.track);
  return parts.join(" — ");
}

/* ------------------------------------------------------------------ */
/* جزئيات منهجية نظيفة: بلا أسماء مصادر ولا نماذج                      */
/* ------------------------------------------------------------------ */

/**
 * كلمات بتسمّي مصدر أو نموذج أو كتاب، مش جزئية منهج. أي جزء من
 * مفتاح الدرس فيه كلمة من دول بيتحذف من الاسم المعروض، ولو الاسم
 * كله كده الجزئية ما بتظهرش في القايمة أصلًا (أسئلتها لسه بتدخل
 * في «كل المنهج» لما مفيش جزئية مختارة).
 */
const SOURCE_OR_MODEL_WORDS =
  /نموذج|نماذج|امتحان|امتحانات|اختبار\s*الدور|مراجعة|كتاب|مصدر|مرجع|ملخص|مذكرة|بنك\s*أسئلة|وزارة|موقع|تجريبي|استرشادي|سابق|سابقة|دور\s*(أول|ثاني|اول|ثاني)|model|exam|book|source|reference|mock|test\s*\d/i;

const ARABIC_RE = /[\u0600-\u06FF]/;

/** تنظيف جزء عربي واحد من مفتاح درس أو عنوان موضوع. */
function cleanArabicSegment(segment: string): string | null {
  let text = segment.replace(/\s+/g, " ").trim();
  if (!text || !ARABIC_RE.test(text)) return null;
  if (SOURCE_OR_MODEL_WORDS.test(text)) return null;
  if (text.length > 60 || text.endsWith(".")) return null;
  // أكواد لاتينية لاصقة في العنوان العربي (اسم مصدر أو هاش) بتتشال،
  // والكلام العربي والأرقام بس اللي بيتبقوا.
  text = text
    .replace(/[A-Za-z][A-Za-z0-9_-]*/g, " ")
    .replace(/[_#*]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[-–—:،,.\s]+|[-–—:،,.\s]+$/g, "")
    .trim();
  if (!text || !ARABIC_RE.test(text)) return null;
  if (text.length > 90) text = text.slice(0, 90).trim();
  return text;
}

/** استخراج فصل/درس/وحدة برقم من جزء لاتيني زي phy-ch1 أو ch1-l2. */
function latinCurriculumParts(segment: string): string[] {
  const parts: string[] = [];
  const lower = segment.toLowerCase();
  const unit = /(?:^|[-_\s])(?:unit|u)\s*[-_]?\s*0*(\d{1,2})(?=$|[-_\s])/.exec(lower);
  if (unit) parts.push(`الوحدة ${unit[1]}`);
  const chapter = /(?:^|[-_\s])(?:chapter|ch)\s*[-_]?\s*0*(\d{1,2})(?=$|[-_\s])/.exec(lower);
  if (chapter) parts.push(`الفصل ${chapter[1]}`);
  const lesson = /(?:^|[-_\s])(?:lesson|l)\s*[-_]?\s*0*(\d{1,2})(?=$|[-_\s])/.exec(lower);
  if (lesson) parts.push(`الدرس ${lesson[1]}`);
  return parts;
}

/**
 * اسم جزئية منهجية نظيف من مفتاح الدرس المخزن (وعنوان الموضوع
 * احتياطيًا). «physics-emtehan:ch1:l1» بتبقى «الفصل 1 — الدرس 1»،
 * و«الوحدة الأولى/الفصل الرابع» بتفضل زي ما هي، و«2026-physics:m7»
 * (نموذج بس) بترجع null فما تظهرش في القايمة.
 */
export function cleanPartialLabel(
  lessonKey: string | null | undefined,
  topic?: string | null | undefined
): string | null {
  const fromKey = labelFromRaw(String(lessonKey ?? ""));
  if (fromKey) return fromKey;
  return labelFromRaw(String(topic ?? ""));
}

function labelFromRaw(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const segments = text.split(/[:/|]+/).map((part) => part.trim()).filter(Boolean);
  const words: string[] = [];
  for (const segment of segments) {
    if (ARABIC_RE.test(segment)) {
      const cleaned = cleanArabicSegment(segment);
      if (cleaned && !words.includes(cleaned)) words.push(cleaned);
      continue;
    }
    for (const part of latinCurriculumParts(segment)) {
      if (!words.includes(part)) words.push(part);
    }
  }
  if (words.length > 1) {
    const aliases: Record<string, string> = {
      "التفاضل": "التفاضل والتكامل",
      "التكامل": "التفاضل والتكامل",
      "الحمض النووي DNA": "الحمض النووي",
    };
    words[0] = aliases[words[0]] ?? words[0];
  }
  return words.length > 0 ? words.join(" — ") : null;
}

/** عنوان موضوع نظيف يصلح اسمًا بديلًا للجزئية في المطابقة والعرض. */
export function cleanTopicAlias(topic: string | null | undefined): string | null {
  const raw = String(topic ?? "").trim();
  if (!raw || raw.length > 90) return null;
  return labelFromRaw(raw);
}

/** معرّف ثابت للجزئية من اسمها النظيف بس — مفيش مفتاح خام ولا مصدر. */
export function partialIdOf(label: string): string {
  // cyrb53 مزدوج: ثابت بين الواجهة والخادم ومن غير اعتماد على crypto.
  const hash = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < label.length; i++) {
      const ch = label.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  };
  return `p_${hash(1)}${hash(2)}`;
}

export interface TeacherBankPartial {
  id: string;
  /** الاسم المنهجي النظيف اللي المدرس بيشوفه. */
  label: string;
  count: number;
  /** عناوين موضوعات نظيفة جوه الجزئية، للمطابقة بالنص الحر. */
  aliases: string[];
  /** مفاتيح الدروس الخام ورا الاسم — خادم بس، ما بتطلعش للواجهة. */
  lessonKeys: string[];
  /** موضوعات خام ورا الاسم لما التصنيف في topic — خادم بس. */
  topics: string[];
}

const ORDINAL_WORDS: Record<string, number> = {
  "الأول": 1, "الاول": 1, "الأولى": 1, "الاولى": 1,
  "الثاني": 2, "الثانية": 2, "الثانى": 2,
  "الثالث": 3, "الثالثة": 3,
  "الرابع": 4, "الرابعة": 4,
  "الخامس": 5, "الخامسة": 5,
  "السادس": 6, "السادسة": 6,
  "السابع": 7, "السابعة": 7,
  "الثامن": 8, "الثامنة": 8,
  "التاسع": 9, "التاسعة": 9,
  "العاشر": 10, "العاشرة": 10,
};

/** مفتاح ترتيب منهجي: وحدة ثم فصل ثم درس، بالأرقام أو بالترتيبيات. */
function partialSortKey(label: string): [number, number, number, string] {
  const numAfter = (word: string): number => {
    const match = new RegExp(`${word}\\s+(\\S+)`).exec(label);
    if (!match) return 0;
    const digit = Number(match[1].replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
    if (Number.isFinite(digit) && digit > 0) return digit;
    return ORDINAL_WORDS[match[1]] ?? 0;
  };
  return [numAfter("الوحدة"), numAfter("الفصل"), numAfter("الدرس"), label];
}

/**
 * تجميع صفوف البنك في جزئيات نظيفة مدمجة: نفس الاسم المنهجي من
 * مصادر/مفاتيح مختلفة بيبقى بند واحد بعدد مجموع، واختياره بيجيب
 * أسئلة كل مفاتيحه مدمجة من غير تكرار (الاختيار نفسه بيشيل
 * المكرر نصًا). الصف اللي مفتاحه نموذج/مصدر بس ما بيصنعش بند.
 */
export function groupTeacherBankPartials(
  rows: { lesson_key: string | null; topic?: string | null; count?: number | null }[]
): TeacherBankPartial[] {
  const groups = new Map<
    string,
    TeacherBankPartial & { aliasSet: Set<string>; keySet: Set<string>; topicSet: Set<string> }
  >();
  let totalRows = 0;
  for (const row of rows) {
    const key = (row.lesson_key ?? "").trim();
    // صف مجمّع من RPC بييجي بعدده؛ صف عادي عدده واحد. العدد الغلط
    // (صفر/سالب/مش رقم) ما بيصنعش جزئية وهمية.
    const weight = Math.floor(Number(row.count ?? 1));
    if (!Number.isFinite(weight) || weight < 1) continue;
    const labelFromKey = cleanPartialLabel(key, null);
    const label = labelFromKey ?? cleanPartialLabel(null, row.topic);
    if (!label) continue;
    totalRows += weight;
    let group = groups.get(label);
    if (!group) {
      group = {
        id: partialIdOf(label),
        label,
        count: 0,
        aliases: [],
        lessonKeys: [],
        topics: [],
        aliasSet: new Set(),
        keySet: new Set(),
        topicSet: new Set(),
      };
      groups.set(label, group);
    }
    group.count += weight;
    const topic = (row.topic ?? "").trim();
    // topic مفتاح اختيار بس لما الاسم نفسه جاي منه (رياضيات:
    // lesson_key فاضي والتصنيف في topic). لو الاسم جاي من
    // lesson_key، الاختيار بالمفتاح أدق؛ حفظ topic كمان كان
    // بيوسّع الاختيار لصفوف دروس تانية شايلة نفس العنوان.
    if (!labelFromKey && topic && !group.topicSet.has(topic)) {
      group.topicSet.add(topic);
      group.topics.push(topic);
    }
    if (labelFromKey && key && !group.keySet.has(key)) {
      group.keySet.add(key);
      group.lessonKeys.push(key);
    }
    const alias = cleanTopicAlias(row.topic);
    if (alias && alias !== label && !group.aliasSet.has(alias) && group.aliases.length < 12) {
      group.aliasSet.add(alias);
      group.aliases.push(alias);
    }
  }
  const all = [...groups.values()].map(
    ({ aliasSet: _a, keySet: _k, topicSet: _t, ...partial }) => partial
  );
  // ذيل topic في البنك وصف سيناريو سؤال لا دروس (أغلبه سؤال واحد):
  // في البرك الكبيرة تعرض الجزئية من 20 سؤالًا، والباقي يطوى في
  // «تدريبات شاملة على الباب» فلا تختفي الأسئلة ولا تتلوث القائمة.
  const threshold = totalRows > 2000 ? 20 : 1;
  const shown = all.filter((partial) => partial.count >= threshold);
  const folded = new Map<string, TeacherBankPartial>();
  for (const partial of all.filter((item) => item.count < threshold)) {
    const chapter = partial.label.split(" — ")[0]?.trim() || "المادة";
    const label = `تدريبات شاملة على ${chapter}`;
    const bucket = folded.get(label) ?? {
      id: partialIdOf(label),
      label,
      count: 0,
      aliases: [],
      lessonKeys: [],
      topics: [],
    };
    bucket.count += partial.count;
    for (const key of partial.lessonKeys) {
      if (!bucket.lessonKeys.includes(key)) bucket.lessonKeys.push(key);
    }
    for (const topic of partial.topics) {
      if (!bucket.topics.includes(topic)) bucket.topics.push(topic);
    }
    // أسماء الموضوعات المطوية تفضل قابلة للمطابقة بالنص الحر.
    for (const alias of [partial.label, ...partial.aliases]) {
      if (alias !== label && !bucket.aliases.includes(alias) && bucket.aliases.length < 12) {
        bucket.aliases.push(alias);
      }
    }
    folded.set(label, bucket);
  }
  return [...shown, ...folded.values()].sort((a, b) => {
      const ka = partialSortKey(a.label);
      const kb = partialSortKey(b.label);
      for (let i = 0; i < 3; i++) {
        if (ka[i] !== kb[i]) return (ka[i] as number) - (kb[i] as number);
      }
      return a.label.localeCompare(b.label, "ar");
    });
}

function quotedInList(values: string[]): string {
  return `(${values.map((value) => `"${value.replace(/"/g, '\\"')}"`).join(",")})`;
}

/**
 * شرط PostgREST لاختيار جزئيات: مفاتيح دروس أو موضوعات خام،
 * اللي موجود منهم. رياضيات اختيارها بالموضوعات بس (lesson_key
 * فاضي)، وتجاهل الموضوعات كان بيخلي التصفح يرجّع البنك كله.
 * فاضي = مفيش اختيار (كل المنهج)، والمستدعي ما يحطش شرط.
 */
export function partialSelectionOrFilter(
  lessonKeys: string[],
  topics: string[]
): string | null {
  const clauses: string[] = [];
  if (lessonKeys.length > 0) clauses.push(`lesson_key.in.${quotedInList(lessonKeys)}`);
  if (topics.length > 0) clauses.push(`topic.in.${quotedInList(topics)}`);
  return clauses.length > 0 ? clauses.join(",") : null;
}

/** شكل الجزئية اللي بيطلع للواجهة: اسم نظيف وعدد ومعرّف، وبس. */
export function publicPartial(partial: TeacherBankPartial): {
  id: string;
  label: string;
  count: number;
  aliases: string[];
} {
  return { id: partial.id, label: partial.label, count: partial.count, aliases: partial.aliases };
}

/* ------------------------------------------------------------------ */
/* النص الحر: «عاوز الاختبار على إيه بالظبط»                           */
/* ------------------------------------------------------------------ */

/** تطبيع عربي للمطابقة: همزات وتاء مربوطة وألف مقصورة وأرقام عربية. */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[إأآا]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .toLowerCase();
}

const STOPWORDS = new Set(
  [
    "عاوز", "عايز", "اريد", "أريد", "اختبار", "امتحان", "ورقة", "ورقه", "أسئلة", "اسئله",
    "سؤال", "على", "في", "من", "إلى", "الى", "عن", "مع", "و", "أو", "او", "بس", "فقط",
    "كل", "اللي", "ده", "دي", "دا", "هو", "هي", "ما", "لا", "مش", "بعد", "قبل", "عند",
    "اعمل", "اعملي", "هات", "جيب", "حط", "ركز", "تركيز", "شوية", "شويه", "كله", "كلها",
    "مادة", "المادة", "منهج", "المنهج", "ثانوي", "الثانوي", "صف", "الصف", "سنة", "السنة",
    "please", "exam", "test", "questions", "question", "about", "only", "the", "and", "for",
  ].map(normalizeArabic)
);

function tokensOf(text: string): string[] {
  return normalizeArabic(text)
    .split(/[^a-z0-9\u0600-\u06FF]+/)
    .map((token) => token.replace(/^وال/, "").replace(/^ال/, ""))
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token) && !STOPWORDS.has(`ال${token}`));
}

/** مادة تانية مذكورة بالنص في كلام المدرس؟ اسمها ما بيطلعش في الرد. */
export function mentionsForeignSubject(text: string, lockedSubject: string): boolean {
  const normalized = ` ${normalizeArabic(text)} `;
  for (const subject of SUBJECTS) {
    if (subject === lockedSubject) continue;
    const name = normalizeArabic(subject);
    const bare = name.replace(/^ال/, "");
    if (normalized.includes(name) || (bare.length >= 4 && normalized.includes(` ${bare} `))) {
      return true;
    }
  }
  // أسماء عامية مميزة لمواد تانية («كيميا» لمدرس فيزياء مثلًا).
  const colloquial: Record<string, string> = {
    "كيميا": "الكيمياء", "فيزيا": "الفيزياء", "احياء": "الأحياء",
    "جيولوجيا": "الجيولوجيا", "فرنساوي": "اللغة الفرنسية",
    "الماني": "اللغة الألمانية", "ايطالي": "اللغة الإيطالية",
    "اسباني": "اللغة الإسبانية", "صيني": "اللغة الصينية",
    "جغرافيا": "الجغرافيا", "فلسفة": "الفلسفة والمنطق",
  };
  for (const [word, subject] of Object.entries(colloquial)) {
    if (subject !== lockedSubject && normalized.includes(` ${normalizeArabic(word)} `)) return true;
  }
  // أسماء إنجليزية للمواد التانية في النص الحر.
  const english: Record<string, string> = {
    physics: "الفيزياء", chemistry: "الكيمياء", biology: "الأحياء", geology: "الجيولوجيا",
    mathematics: "الرياضيات", geography: "الجغرافيا", history: "التاريخ",
    philosophy: "الفلسفة والمنطق", economics: "الاقتصاد",
  };
  for (const [word, subject] of Object.entries(english)) {
    if (subject !== lockedSubject && new RegExp(`\\b${word}\\b`).test(normalized)) return true;
  }
  return false;
}

export interface FreeTextUnderstanding {
  /** جزئيات مادة المدرس اللي النص اتطابق معاها، مرتبة بقوة المطابقة. */
  matched: { id: string; label: string; score: number }[];
  /** النص بيطلب مادة تانية غير مادة المدرس. */
  foreignSubject: boolean;
  /** صف/نظام/شعبة مذكورين صراحة في النص، لو اتقالوا. */
  scopePatch: Partial<TeacherBankScope>;
}

const GRADE_PHRASES: [RegExp, number][] = [
  [/(اولي|الأولى|الاولى|الاول|الأول)\s*(ثانوي)?/, 1],
  [/(تانيه|ثانيه|الثانيه|الثاني|تاني)\s*(ثانوي)?/, 2],
  [/(تالته|ثالثه|الثالثه|الثالث|تالت)\s*(ثانوي)?/, 3],
];

function parseScopePatch(text: string): Partial<TeacherBankScope> {
  const normalized = normalizeArabic(text);
  const patch: Partial<TeacherBankScope> = {};
  // الصف بيتاخد بس لو مربوط بـ«ثانوي» أو «الصف» صراحة، عشان «الدرس
  // التالت» ما يبقاش صف تالتة بالغلط.
  const gradeMatch =
    /(?:الصف\s+)?(الاول|الاولي|اولي|الثاني|الثانيه|تانيه|الثالث|الثالثه|تالته)\s+ثانوي/.exec(
      normalized
    ) ?? /الصف\s+(الاول|الثاني|الثالث|1|2|3)\b/.exec(normalized);
  if (gradeMatch) {
    const word = normalizeArabic(gradeMatch[1]);
    for (const [pattern, grade] of GRADE_PHRASES) {
      if (pattern.test(word)) patch.grade = grade;
    }
    if (/^[123]$/.test(word)) patch.grade = Number(word);
  }
  if (/بكالوريا/.test(normalized)) patch.system = "baccalaureate";
  else if (/تعليم عام|النظام العام|عام\s+ثانوي/.test(normalized)) patch.system = "general";
  const tracks = [
    "الطب وعلوم الحياة", "الهندسة وعلوم الحاسب", "الآداب والفنون",
    "علمي علوم", "علمي رياضة", "علمي", "أدبي",
  ];
  for (const track of tracks) {
    if (normalized.includes(normalizeArabic(track))) {
      patch.track = track;
      break;
    }
  }
  return patch;
}

/**
 * مطابقة النص الحر بجزئيات مادة المدرس فقط — مطابقة حتمية على
 * الأسماء النظيفة وعناوين الموضوعات، من غير موديل ومن غير ما
 * النص يفتح أي مادة أو جزئية بره القايمة اللي اتبعتت له.
 */
export function matchFreeTextToPartials(
  text: string,
  partials: { id: string; label: string; aliases?: string[] }[],
  lockedSubject: string
): FreeTextUnderstanding {
  const foreignSubject = mentionsForeignSubject(text, lockedSubject);
  const scopePatch = parseScopePatch(text);
  const wanted = new Set(tokensOf(text));
  if (wanted.size === 0) return { matched: [], foreignSubject, scopePatch };

  // «الفصل ٢» / «الدرس التالت» / «الوحدة الأولى» إشارة صريحة برقم.
  const explicit = new Set<string>();
  const normalizedText = normalizeArabic(text);
  for (const kind of ["الفصل", "الدرس", "الوحده"]) {
    const re = new RegExp(`${kind}\\s+(\\d{1,2}|الاول|الاولي|الثاني|الثانيه|الثالث|الثالثه|الرابع|الرابعه|الخامس|الخامسه|السادس|السادسه|السابع|السابعه|الثامن|الثامنه|التاسع|التاسعه|العاشر|العاشره)`, "g");
    for (const match of normalizedText.matchAll(re)) {
      const num = /^\d+$/.test(match[1])
        ? Number(match[1])
        : ORDINAL_WORDS[Object.keys(ORDINAL_WORDS).find((k) => normalizeArabic(k) === match[1]) ?? ""] ?? 0;
      if (num > 0) explicit.add(`${kind === "الوحده" ? "الوحدة" : kind} ${num}`);
    }
  }

  const scored: { id: string; label: string; score: number }[] = [];
  for (const partial of partials) {
    const labelTokens = new Set(tokensOf(partial.label));
    const aliasTokens = new Set((partial.aliases ?? []).flatMap((alias) => tokensOf(alias)));
    let score = 0;
    for (const token of wanted) {
      if (labelTokens.has(token)) score += token.length >= 4 ? 3 : 2;
      else if (aliasTokens.has(token)) score += token.length >= 4 ? 2 : 1;
    }
    for (const marker of explicit) {
      if (partial.label.includes(marker)) score += 6;
      // عنوان ترتيبي زي «الفصل الرابع» بيطابق «الفصل 4» بعد التحويل.
      const [kind, num] = marker.split(" ");
      const ordinal = Object.entries(ORDINAL_WORDS).find(([, n]) => n === Number(num));
      if (ordinal && partial.label.includes(`${kind} ${ordinal[0]}`)) score += 6;
    }
    // عتبة محافظة: كلمة قوية واحدة من اسم الجزئية أو كلمتين،
    // وإلا النص ما اتفهمش ومش بنخمّن جزئية من عندنا.
    if (score >= 3) scored.push({ id: partial.id, label: partial.label, score });
  }
  scored.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label, "ar"));
  return { matched: scored.slice(0, 6), foreignSubject, scopePatch };
}

/** جملة الفهم اللي بتتعرض للمدرس قبل ما الورقة تتبني وبعدها. */
export function understandingLine(input: {
  subject: string;
  scope: TeacherBankScope;
  partialLabels: string[];
}): string {
  const partials =
    input.partialLabels.length > 0
      ? `الجزئيات: ${input.partialLabels.join(" + ")} (مدمجة في ورقة واحدة)`
      : "كل جزئيات المنهج في النطاق ده";
  return `فهمنا: ${input.subject} بس — ${scopeLabel(input.scope)} — ${partials}.`;
}
