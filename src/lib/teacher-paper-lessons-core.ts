/**
 * جزئيات ورقة المدرس: أسماء منهجية نظيفة فقط.
 *
 * البنك تاريخيًا خلط ثلاثة أشياء في lesson_key/source_book: الدرس
 * الحقيقي، واسم الكتاب/الموقع، ورمز النموذج (m3 / exam-model).
 * المدرس لازم يختار «الاختبار على جزئية إيه» باسم درس أو باب يفهمه،
 * فالقائمة هنا بتتبني من topic المنهجي (أو مقطع عربي نظيف من
 * lesson_key) وبتخفي أي اسم مصدر أو نموذج أو كود. الصف بلا جزئية
 * نظيفة يفضل متاحًا في «المادة كلها» ولا يظهر باسم غريب.
 */

export interface PaperLessonSelection {
  label: string;
  topics: string[];
  lessonKeys: string[];
}

export interface PaperLesson extends PaperLessonSelection {
  id: string;
  count: number;
}

export interface PaperLessonRow {
  topic?: string | null;
  lesson_key?: string | null;
}

const SOURCE_WORDS =
  /(وزارة|موقع|نموذج|استرشادي|كتاب|المرجع|الامتحان|اختبار الدور|مراجعة|الأضواء|المعاصر|exam|model|source|http|www\.|مستر|أستاذ|دكتور|د\.|20\d{2}|19\d{2})/i;

/** تطبيع عربي للمقارنة والتجميع، مش للعرض. */
export function normalizeArabic(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripChapterPrefix(raw: string): string {
  const parts = raw.split(/[:：\-–—|/]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    const first = normalizeArabic(parts[0]);
    if (/^(الوحده|وحده|الفصل|فصل|الباب|باب|الدرس|درس|الجزئيه|جزئيه)\b/.test(first)) {
      return parts.slice(1).join(" — ");
    }
  }
  return raw.trim();
}

/** اسم جزئية صالح للعرض على المدرس، أو null لو مصدر/نموذج/كود. */
export function cleanLessonLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let label = stripChapterPrefix(raw.trim().replace(/\s+/g, " "));
  label = label.replace(/^(الدرس|درس|الجزئية|جزئية)\s*[:：-]?\s*/u, "").trim();
  // صيغة البنك الفعلية «باب/جزئية» أو «باب: جزئية»: تعرض كباب — جزئية.
  const slashParts = label.split(/\s*[/:]\s*/).filter(Boolean);
  if (slashParts.length === 2) {
    const [chapter, lesson] = slashParts;
    if (
      cleanLessonLabel(chapter) &&
      cleanLessonLabel(lesson) &&
      normalizeArabic(chapter) !== normalizeArabic(lesson)
    ) {
      // توحيد أبواب مترادفة حتى لا تتفتت الجزئية الواحدة على اسمين.
      const chapterAliases: Record<string, string> = {
        "التفاضل": "التفاضل والتكامل",
        "التكامل": "التفاضل والتكامل",
        "الحمض النووي dna": "الحمض النووي",
      };
      const lessonAliases: Record<string, string> = {
        "نظرية ذات الحدين": "ذات الحدين",
        "التركيب": "تركيب DNA",
      };
      return `${chapterAliases[chapter] ?? chapter} — ${lessonAliases[lesson] ?? lesson}`;
    }
    return cleanLessonLabel(slashParts[1]) ?? cleanLessonLabel(slashParts[0]);
  }
  if (slashParts.length > 2) return null;
  if (label.length < 3 || label.length > 60 || label.endsWith(".")) return null;
  if (!/[\u0600-\u06FF]/.test(label)) return null;
  if (SOURCE_WORDS.test(label)) return null;
  if (/\b(?:m|ch|l|u|q)\d+\b/i.test(label)) return null;
  if (/[_\\]/.test(label)) return null;
  const letters = label.replace(/[^\p{L}]/gu, "").length;
  const digits = label.replace(/\D/g, "").length;
  if (letters < 3 || digits > letters) return null;
  // عنوان منهجي حقيقي مش جملة طويلة ولا اسم شخص من كلمتين غامضتين
  // بلا أي كلمة منهجية؛ لكن أسماء دروس كثيرة قصيرة، فلا نشترط قاموسًا.
  return label;
}

function candidateOf(row: PaperLessonRow): { label: string; topic?: string; lessonKey?: string } | null {
  const topicLabel = cleanLessonLabel(row.topic);
  if (topicLabel && row.topic) return { label: topicLabel, topic: row.topic.trim() };
  const key = (row.lesson_key ?? "").trim();
  if (key) {
    // مقطع عربي نظيف واحد من المفتاح فقط؛ لا نعرض تركيب المصدر كله.
    for (const part of key.split(/[:/|]+/)) {
      const label = cleanLessonLabel(part);
      if (label) return { label, lessonKey: key };
    }
  }
  return null;
}

/** تجميع الصفوف في جزئيات نظيفة بعدّاد، ودمج صيغ الاسم المتقاربة. */
export function buildPaperLessons(rows: readonly PaperLessonRow[]): PaperLesson[] {
  const groups = new Map<
    string,
    { labels: Map<string, number>; topics: Set<string>; lessonKeys: Set<string>; count: number }
  >();
  for (const row of rows) {
    const candidate = candidateOf(row);
    if (!candidate) continue;
    const id = normalizeArabic(candidate.label)
      .split(" ")
      .map((word) => (word.startsWith("ال") && word.length > 4 ? word.slice(2) : word))
      .join(" ");
    if (!id) continue;
    const group = groups.get(id) ?? {
      labels: new Map<string, number>(),
      topics: new Set<string>(),
      lessonKeys: new Set<string>(),
      count: 0,
    };
    group.labels.set(candidate.label, (group.labels.get(candidate.label) ?? 0) + 1);
    if (candidate.topic) group.topics.add(candidate.topic);
    if (candidate.lessonKey) group.lessonKeys.add(candidate.lessonKey);
    group.count += 1;
    groups.set(id, group);
  }
  const all = [...groups.entries()].map(([id, group]) => ({
    id,
    label: [...group.labels.entries()].sort((a, b) => b[1] - a[1])[0][0],
    count: group.count,
    topics: [...group.topics],
    lessonKeys: [...group.lessonKeys],
  }));
  // ذيل الجزئيات في البنك وصف سيناريو سؤال لا دروس (أغلبها سؤال واحد):
  // في البرك الكبيرة تعرض الجزئية من 20 سؤالًا، والباقي يطوى في
  // «تدريبات شاملة على الباب» فلا تختفي الأسئلة ولا تتلوث القائمة.
  const threshold = rows.length > 2000 ? 20 : 1;
  const shown = all.filter((lesson) => lesson.count >= threshold);
  const folded = new Map<string, PaperLesson>();
  for (const lesson of all.filter((item) => item.count < threshold)) {
    const chapter = lesson.label.split(" — ")[0]?.trim() || "المادة";
    const id = `شامل ${normalizeArabic(chapter)}`;
    const bucket = folded.get(id) ?? {
      id,
      label: `تدريبات شاملة على ${chapter}`,
      count: 0,
      topics: [],
      lessonKeys: [],
    };
    bucket.count += lesson.count;
    bucket.topics.push(...lesson.topics);
    bucket.lessonKeys.push(...lesson.lessonKeys);
    folded.set(id, bucket);
  }
  return [...shown, ...folded.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label, "ar")
  );
}

const STOPWORDS = new Set(
  [
    "عاوز", "عايز", "اريد", "اختبار", "امتحان", "ورقه", "اسئله", "سؤال",
    "على", "في", "من", "الي", "عن", "مع", "و", "ثم", "او", "درس",
    "باب", "جزئيه", "وحده", "فصل", "شامل", "دمج", "ادمج", "اعمل",
    "حط", "ركز", "فقط", "بس", "كل", "الماده", "بالظبط", "لو", "سمحت",
  ].map(normalizeArabic)
);

const SYNONYMS: Record<string, string[]> = {
  "مشتقه": ["تفاضل", "مشتقات"],
  "مشتقات": ["تفاضل", "مشتقه"],
  "نهايه": ["نهايات"],
  "نهايات": ["نهايه"],
  "داله": ["دوال"],
  "دوال": ["داله"],
  "احتمال": ["احتمالات"],
  "احتمالات": ["احتمال"],
  "متتابعه": ["متتابعات"],
  "متتابعات": ["متتابعه"],
  "مصفوفه": ["مصفوفات"],
  "مصفوفات": ["مصفوفه"],
  "لوغاريتم": ["لوغاريتمات"],
  "لوغاريتمات": ["لوغاريتم"],
  "مثلثات": ["حساب المثلثات"],
  "فراغيه": ["هندسه فراغيه", "فراغ"],
  "مركبه": ["اعداد مركبه", "الاعداد المركبه"],
  "مخروطيه": ["قطوع مخروطيه"],
};

function tokensOf(raw: string): string[] {
  return normalizeArabic(raw)
    .split(" ")
    .map((word) => {
      // واو العطف الملتصقة: «والنهايات» = النهايات.
      const bare = word.startsWith("وال") && word.length > 5 ? word.slice(1) : word;
      return bare.startsWith("ال") && bare.length > 4 ? bare.slice(2) : bare;
    })
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

/**
 * فهم طلب حر («عاوز اختبار على التفاضل والنهايات») ومطابقته بجزئيات
 * مادة المدرس فقط. لا اختراع: النتيجة جزئيات موجودة فعلًا بعدّاداتها،
 * والمدرس يؤكدها قبل البناء.
 */
export function matchPaperLessons(
  text: string,
  lessons: readonly PaperLesson[]
): { matched: PaperLesson[]; understood: string } {
  const normalized = normalizeArabic(text);
  const tokens = tokensOf(text);
  // طلب باب كامل («الوراثة والحمض النووي») يطابق الباب كله كاختيار
  // واحد مدموج، لا كل جزئية فيه على حدة.
  const chapters = new Map<string, PaperLesson[]>();
  for (const lesson of lessons) {
    const chapter = lesson.label.split(" — ")[0]?.trim();
    if (!chapter || lesson.label.startsWith("تدريبات شاملة")) continue;
    const list = chapters.get(chapter) ?? [];
    list.push(lesson);
    chapters.set(chapter, list);
  }
  const chapterMatched: PaperLesson[] = [];
  const coveredChapters = new Set<string>();
  for (const [chapter, chapterLessons] of chapters) {
    const chapterTokens = tokensOf(chapter);
    const mentioned =
      normalized.includes(normalizeArabic(chapter)) ||
      (chapterTokens.length > 0 && chapterTokens.every((t) => tokens.includes(t)));
    // باب من كلمة واحدة عامة لا يكفي وحده إلا لو ظهر بنصه.
    if (!mentioned) continue;
    const specific = chapterLessons.some((lesson) => {
      const lessonPart = lesson.label.split(" — ")[1] ?? "";
      return tokensOf(lessonPart).some((t) => t.length >= 5 && tokens.includes(t));
    });
    if (specific) continue;
    coveredChapters.add(chapter);
    chapterMatched.push({
      id: `باب ${normalizeArabic(chapter)}`,
      label: `${chapter} (الباب كله)`,
      count: chapterLessons.reduce((sum, l) => sum + l.count, 0),
      topics: [...new Set(chapterLessons.flatMap((l) => l.topics))],
      lessonKeys: [...new Set(chapterLessons.flatMap((l) => l.lessonKeys))],
    });
  }
  const expanded = new Set(tokens);
  for (const token of tokens) {
    for (const synonym of SYNONYMS[token] ?? []) {
      for (const part of tokensOf(synonym)) expanded.add(part);
    }
  }
  const scored = lessons
    .filter((lesson) => !coveredChapters.has(lesson.label.split(" — ")[0]?.trim() ?? ""))
    .map((lesson) => {
      const labelNorm = normalizeArabic(lesson.label);
      // الدرجة على اسم الجزئية نفسه لا الباب: «التفاضل» في الطلب لا
      // يجلب كل جزئيات باب التفاضل، وطلب الباب الكامل له مساره فوق.
      const lessonPart = lesson.label.split(" — ")[1] ?? lesson.label;
      const labelTokens = tokensOf(lessonPart);
      let score = 0;
      if (labelNorm && normalized.includes(labelNorm)) score += 10;
      for (const token of labelTokens) {
        if (expanded.has(token)) score += token.length >= 5 ? 7 : 2;
      }
      // كل كلمات الجزئية القصيرة موجودة في الطلب = مطابقة قوية.
      if (labelTokens.length > 0 && labelTokens.every((t) => expanded.has(t))) score += 5;
      return { lesson, score };
    })
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score || b.lesson.count - a.lesson.count);

  // لا نغرق المدرس بكل جزئية فيها كلمة عامة: الأقوى، وبحد أقصى ست.
  const top = scored[0]?.score ?? 0;
  const matched = [
    ...chapterMatched,
    ...scored
      .filter((item) => item.score >= 7 || item.score >= Math.max(3, top - 4))
      .slice(0, 6)
      .map((item) => item.lesson),
  ].slice(0, 6);
  return {
    matched,
    understood: matched.length
      ? `فهمت إنك عاوز الاختبار على: ${matched.map((l) => `${l.label} (${l.count} سؤال متاح)`).join(" + ")}`
      : "ما لقتش جزئية مطابقة بالاسم ده في مادتك. اختار من القائمة أو اكتب اسم الدرس/الباب زي ما هو في المنهج.",
  };
}
