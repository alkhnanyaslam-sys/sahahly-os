/**
 * بوابة النص الشرعي: أي سؤال فيه اقتباس من القرآن بيتقارن حرف بحرف بنص قرآني
 * معتمد، مش بيتحل.
 *
 * السبب: في تشغيل حقيقي على ورقة تربية دينية، المولّد كتب سؤال ترتيب كلمات على
 * «إنا أرسلنا ..... إلى قومه» والإجابة المطبوعة «موسى». النص «إِنَّا أَرْسَلْنَا
 * نُوحًا إِلَى قَوْمِهِ». الفاحص المستقل وافق على «موسى» لأنه حلّ السؤال بدل ما
 * يقرأ النص، فالسؤال عدّى «متحقق». الغلط مش إجابة غلط في كويز: ده نص ديني
 * محرّف على منصة لطلبة، ومفيش عدد إجابات صحيحة في مكان تاني يعوّضه.
 *
 * القاعدة اللي الملف ده بيطبّقها: الحل مش دليل على النص. النص هو الدليل.
 * - الاقتباس بيتطابق مع النص المعتمد بعد شيل التشكيل والتطويل وتوحيد الألف.
 * - مفيش تطابق، أو مفيش نص معتمد نقدر نقارن بيه: السؤال بيتوقف، مش بيتطبع.
 * - الحديث الشريف مالوش مدونة معتمدة موصولة هنا، فبينتوقف دايمًا وبيتكتب على
 *   السؤال إن السبب هو ده. بوابة بتقول «مش قادرة» أصدق من بوابة بتوافق.
 */

/**
 * النص القرآني المعتمد: مصحف التنزيل، الرسم العثماني، سطر لكل آية (٦٢٣٥ سطرًا).
 * المصدر: tanzil.net (نص التنزيل)، عن نسخة quranacademy/quran-text على GitHub.
 * الترخيص (نص شروط مشروع التنزيل من صفحة التنزيل، ٢٠٢٦-١٢-٢٠):
 * «Permission is granted to copy and distribute verbatim copies of the Quran text
 * provided here, but changing the text is not allowed. The text can be used in any
 * website or application, provided that its source (Tanzil Project) is clearly
 * indicated, and a link is made to tanzil.net to enable users to keep track of
 * changes.» — الإصدار ١٫١، فبراير ٢٠٢١.
 * الإسناد الظاهر للمدرس موجود في BankBrowser تحت قايمة الأسئلة.
 * الملف نفسه في src/lib/data/quran-uthmani.txt، وبيتقري وقت التشغيل مرة واحدة.
 * لو الملف مش موجود لأي سبب، بيرجع null، والبوابة بتوقف أي اقتباس بدل ما تفترضه صح.
 */
let corpusCache: string | null | undefined;
export function loadQuranCorpus(): string | null {
  if (corpusCache !== undefined) return corpusCache;
  try {
    corpusCache = normalizeArabic(QURAN_UTHMANI);
  } catch {
    corpusCache = null;
  }
  return corpusCache;
}

import { QURAN_UTHMANI } from "@/lib/data/quran-uthmani";

export type ScriptureKind = "quran" | "hadith";

export interface ScriptureQuote {
  kind: ScriptureKind;
  /** النص المقتبس زي ما هو في السؤال. */
  raw: string;
  /** علامة الاقتباس اللي اتلقى بها، للشرح في الملاحظة. */
  marker: string;
}

/** علامات الاقتباس القرآني الصريحة. */
const QURAN_MARKERS: Array<{ re: RegExp; label: string }> = [
  { re: /﴿([^﴾]{4,400})﴾/g, label: "بين قوسي ﴿ ﴾" },
  { re: /قال\s+تعالى\s*:?\s*[«"]([^»"]{6,400})[»"]/g, label: "بعد «قال تعالى»" },
  { re: /قال\s+الله\s+تعالى\s*:?\s*[«"]([^»"]{6,400})[»"]/g, label: "بعد «قال الله تعالى»" },
  { re: /قال\s+تعالى\s*:?\s*(?!﴿|[«"])([^\n«»":]{10,300})/g, label: "بعد «قال تعالى» بدون قوسين" },
  // آية بفراغ جوه «» من غير «قال تعالى» ولا ﴿ ﴾، والتشكيل هو العلامة الوحيدة.
  // حالة حقيقية من سطح الكويز (ورقة تربية دينية إعدادي ٢٠١٧): «الَّذِي لَهُ
  // ............. السَّمَاوَاتِ وَالْأَرْضِ». البوابة كانت بتفوّتها لأن صدى
  // النص المعتمد كان مقطع واحد بس («الذي له») والشرط كان مقطعين.
  { re: /«([^»]{4,400}[.]{3,}[^»]{0,400})»/g, label: "بين «» وفيها فراغ" },
];

/** علامات الحديث: مفيش مدونة، فمجرد وجودها بيوقف السؤال. */
const HADITH_MARKERS: Array<{ re: RegExp; label: string }> = [
  { re: /قال\s+رسول\s+الله|قال\s+النبي|عن\s+النبي\s+ﷺ/g, label: "نص حديث" },
  { re: /رواه\s+\S+|متفق\s+عليه|صلى\s+الله\s+عليه\s+وسلم/g, label: "إسناد حديث" },
];

/** تشكيل وعلامات قرآنية وتطويل: بتتشال قبل المقارنة. */
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/**
 * توحيد النص للمقارنة: شيل التشكيل والتطويل، وتوحيد الألف والياء والتاء المربوطة،
 * وتوحيد الهمزات، وشيل علامات الترقيم والمسافات الزيادة.
 */
export function normalizeArabic(text: string): string {
  return text
    // النص المعتمد بيكتب الياء «ی» (U+06CC) والكاف «ک» (U+06A9)، وفيه مسافات
    // صفرية العرض جوه الكلمة («السمـٰوٰت»). تحويل دول لفراغات كان بيكسر
    // الكلمة نفسها («الذ ي») فآية سليمة متتطابقش — توحيد، مش تخفيف.
    .replace(/[\u200a\u200c\u200d\u2060\ufeff]/g, "")
    .replace(/\u06cc/g, "ي")
    .replace(/\u06a9/g, "ك")
    .replace(DIACRITICS, "")
    .replace(/[أإآٱٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\u0621-\u064A\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** الاقتباسات اللي في نص واحد، قرآن وحديث. */
export function findScriptureQuotes(text: string): ScriptureQuote[] {
  const quotes: ScriptureQuote[] = [];
  for (const { re, label } of QURAN_MARKERS) {
    for (const match of text.matchAll(re)) {
      const raw = (match[1] ?? "").trim();
      // البديل الثالث بيقدر يرجع بالتراجع على «:» أو على قوس، فبنتأكد إن النص
      // نفسه مش بيبدأ بعلامة اقتباس تانية (وإلا الاقتباس بيتحسب مرتين).
      if (/^[:﴿«"]/.test(raw)) continue;
      if (raw) quotes.push({ kind: "quran", raw, marker: label });
    }
  }
  for (const { re, label } of HADITH_MARKERS) {
    if (re.test(text)) quotes.push({ kind: "hadith", raw: "", marker: label });
  }
  return quotes;
}

/**
 * اقتباس من غير علامة: سؤال بيحط فراغ جوه آية من غير «قال تعالى» ولا ﴿ ﴾.
 * الحالة الحقيقية كانت كده بالظبط: «إنا أرسلنا ..... إلى قومه».
 *
 * الطريقة: من غير النص المعتمد مفيش طريقة نعرف بيها إن ده قرآن. فبندوّر على
 * مقاطع من كلمتين من السؤال موجودة حرفيًا في النص المعتمد. مقطعين مختلفين
 * معناه إن السؤال ناقل من النص، والفراغ معناه إن فيه كلمة اتشالت — والاتنين
 * مع بعض كفاية عشان نوقف لحد ما نتأكد.
 */
export function findCorpusEcho(questionText: string, normalizedCorpus: string): string | null {
  const words = normalizeArabic(questionText).split(" ").filter(Boolean);
  const hits = new Set<string>();
  for (let i = 0; i + 1 < words.length; i += 1) {
    const pair = `${words[i]} ${words[i + 1]}`;
    if (pair.length < 8) continue;
    if (normalizedCorpus.includes(pair)) hits.add(pair);
  }
  return hits.size >= 2 ? [...hits].join(" | ") : null;
}

/**
 * توحيد بيوسّع الألف الخنجرية (U+0670) لألف عادية.
 *
 * النص العثماني بيكتب «السَّمَٰوَٰت» بألف خنجرية، والتوحيد العادي بيشيلها
 * فتبقى «السموت»، بينما السؤال بيكتب «السماوات». النتيجة: آية صحيحة تمامًا
 * مش بتتطابق. بنقارن بنسختين من النص المعتمد بدل ما نغيّر التوحيد الأساسي،
 * عشان «الرحمن» تفضل تطابق النسخة العادية.
 */
export function normalizeArabicExpanded(input: string): string {
  return normalizeArabic((input ?? "").replace(/\u0670/g, "ا"));
}

export interface ScriptureVerdict {
  /** ينفع السؤال يتطبع؟ */
  publishable: boolean;
  /** ملاحظة تتحط على السؤال، بالعربي. */
  note: string;
  /** تفاصيل للاختبار، مش للعرض. */
  checked: Array<{ kind: ScriptureKind; raw: string; matched: boolean }>;
}

/**
 * الحكم على نص السؤال.
 * @param corpus نص قرآني معتمد، موحّد بـ normalizeArabic. لو مش موجود، أي اقتباس
 *   قرآني بيتوقف — البوابة ما بتفترضش إن الاقتباس صح لمجرد إنه شكله قرآن.
 */
export function checkScripture(questionText: string, answerText: string, corpus: string | null): ScriptureVerdict {
  const quotes = findScriptureQuotes(questionText);
  const normalizedCorpus = corpus ? normalizeArabic(corpus) : null;
  const normalizedCorpusExpanded = corpus ? normalizeArabicExpanded(corpus) : null;

  // من غير علامة، بس فيه صدى من النص المعتمد وفراغ: ده اقتباس لازم يتأكد.
  if (quotes.length === 0 && normalizedCorpus && /[.]{3,}|…{1,}|—{2,}/.test(questionText)) {
    const echo = findCorpusEcho(questionText, normalizedCorpus);
    const fragment = echo ? fragmentAroundBlank(questionText) : null;
    if (echo && fragment) {
      quotes.push({ kind: "quran", raw: fragment, marker: `صدى من النص المعتمد (${echo})` });
    }
  }

  if (quotes.length === 0) return { publishable: true, note: "", checked: [] };
  const checked: ScriptureCheck[] = [];
  const problems: string[] = [];

  for (const quote of quotes) {
    if (quote.kind === "hadith") {
      checked.push({ kind: "hadith", raw: quote.raw, matched: false });
      problems.push(`حديث شريف (${quote.marker}): مفيش نص معتمد موصول نقارن بيه، فالسؤال بيتوقف`);
      continue;
    }
    const normalized = normalizeArabic(quote.raw);
    // أقل من 4 كلمات مش اقتباس كامل، ومقارنته بالمدونة بتبقى ضوضاء.
    if (normalized.split(" ").filter(Boolean).length < 4) {
      checked.push({ kind: "quran", raw: quote.raw, matched: false });
      problems.push(`اقتباس قرآني قصير جدًا للمقارنة (${quote.marker})`);
      continue;
    }
    if (!normalizedCorpus) {
      checked.push({ kind: "quran", raw: quote.raw, matched: false });
      problems.push("مفيش نص قرآني معتمد متاح للمقارنة، فالسؤال بيتوقف");
      continue;
    }
    // الاقتباس نفسه: لو مطابق، خلصنا.
    const isEcho = quote.marker.startsWith("صدى");
    // اقتباس فيه فراغ مايتطابقش "مباشر" أبدًا: الفراغ معناه إن كلمة اتشالت،
    // ومطابقة النافذة بتقبل أي حاجة مكانها — ده اللي كان بيخلي «إنا أرسلنا
    // [موسى] إلى قومه» يعدّي. الاقتباس بفراغ لازم يتركّب بالإجابة ويتطابق.
    const hasBlank = /[.]{3,}|…{1,}|—{2,}/.test(quote.raw);
    const directMatch = hasBlank
      ? false
      : isEcho
        ? normalizedCorpus.includes(normalized) || !!normalizedCorpusExpanded?.includes(normalized)
        : normalizedCorpus.includes(normalized) ||
          !!normalizedCorpusExpanded?.includes(normalized) ||
          containsAnyWindow(normalized, normalizedCorpus);
    if (directMatch) {
      checked.push({ kind: "quran", raw: quote.raw, matched: true });
      continue;
    }
    // الاقتباس فيه فراغ والإجابة هي اللي بتتملى بيه: نجرّب نركّب الآية بالإجابة
    // ونقارن. ده اللي بيمسك الحالة الحقيقية «إنا أرسلنا [موسى] إلى قومه».
    const filled = fillBlanks(quote.raw, answerText);
    const filledNormalized = filled ? normalizeArabic(filled) : "";
    const filledMatched =
      filledNormalized.length > 0 && filledNormalized.split(" ").filter(Boolean).length >= 4
        ? normalizedCorpus.includes(filledNormalized) ||
          !!normalizedCorpusExpanded?.includes(filledNormalized) ||
          matchFilledFragment(filledNormalized, answerText, normalizedCorpus) ||
          (!!normalizedCorpusExpanded &&
            matchFilledFragment(filledNormalized, answerText, normalizedCorpusExpanded))
        : false;
    checked.push({ kind: "quran", raw: quote.raw, matched: filledMatched });
    if (!filledMatched) {
      problems.push(
        filled
          ? `الاقتباس بالإجابة مش مطابق للنص المعتمد (${quote.marker})`
          : `الاقتباس فيه فراغ ومقدرناش نركّبه بالإجابة عشان نقارنه (${quote.marker})`
      );
    }
  }

  if (problems.length === 0) return { publishable: true, note: "", checked };
  return {
    publishable: false,
    note: `نص شرعي مش متحقق: ${problems.join("، ")}.`,
    checked,
  };
}

type ScriptureCheck = { kind: ScriptureKind; raw: string; matched: boolean };

/**
 * تركيب الآية: بيملى الفراغات في الاقتباس بكلمات الإجابة بالترتيب. بيرجع null لو
 * عدد الفراغات مش مساوي لعدد الكلمات، لأن التركيب ساعتها تخمين مش قراءة.
 */
/**
 * هل فيه أي مقطع متصل من النص ده موجود حرفيًا في النص المعتمد؟
 * بنستخدمها لما الاقتباس يكون متلخبط مع كلام السؤال حواليه («أكمل: ...»)،
 * فمقارنة النص كله ببعضه بترفض اقتباسًا سليمًا لمجرد إن قبله كلمة «أكمل».
 */
/**
 * المقطع اللي حوالين الفراغ: 6 كلمات قبله و6 بعده، والفراغ نفسه بيفضل مكانه.
 * بنقارن المقطع ده بس، مش السؤال كله — بنك الكلمات حوالين السؤال («يا قوم»
 * مثلًا) موجود في القرآن برضه، فمقارنة السؤال كله بتخلي الغلط يعدّي.
 */
export function fragmentAroundBlank(questionText: string): string | null {
  const BLANK = /[.]{3,}|…{1,}|—{2,}/;
  const match = questionText.match(BLANK);
  if (!match || match.index === undefined) return null;
  const before = normalizeArabic(questionText.slice(0, match.index)).split(" ").filter(Boolean).slice(-6);
  const after = normalizeArabic(questionText.slice(match.index + match[0].length))
    .split(" ")
    .filter(Boolean)
    .slice(0, 6);
  if (before.length === 0 && after.length === 0) return null;
  return `${before.join(" ")} ..... ${after.join(" ")}`.trim();
}

/**
 * مطابقة المقطع المركّب: لازم المقطع اللي بيتطابق يحتوي على الكلمة اللي جايبها
 * الإجابة. من غير الشرط ده، «الي قومه أن أنذر قومك» بيتطابق لوحده حتى لو
 * الإجابة حطت «موسى» مكان «نوحًا» — والغلط بيعدّي.
 */
export function matchFilledFragment(
  filledNormalized: string,
  answerText: string,
  normalizedCorpus: string
): boolean {
  const words = filledNormalized.split(" ").filter(Boolean);
  const answerWords = normalizeArabic(answerText).split(" ").filter(Boolean);
  const anchor = answerWords.find((word) => words.includes(word));
  if (!anchor) return false;
  const idx = words.indexOf(anchor);
  for (let start = 0; start <= idx; start += 1) {
    for (let end = words.length - 1; end >= idx; end -= 1) {
      if (end - start + 1 < 4) continue;
      if (normalizedCorpus.includes(words.slice(start, end + 1).join(" "))) return true;
    }
  }
  return false;
}

export function containsAnyWindow(text: string, normalizedCorpus: string, minWords = 4): boolean {
  const words = text.split(" ").filter(Boolean);
  for (let size = Math.min(12, words.length); size >= minWords; size -= 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const window = words.slice(start, start + size).join(" ");
      if (normalizedCorpus.includes(window)) return true;
    }
  }
  return false;
}

export function fillBlanks(quote: string, answer: string): string | null {
  const blanks = quote.match(/[.]{3,}|…{1,}|—{2,}|_{2,}/g) ?? [];
  const words = answer
    .replace(/[()«»"'.،؛]/g, " ")
    .split(/[\s،]+/)
    .map((word) => word.trim())
    .filter((word) => word && !/^[0-9٠-٩]+$/.test(word));
  if (blanks.length === 0) return quote;
  if (blanks.length !== words.length) return null;
  let out = quote;
  for (const word of words) out = out.replace(/[.]{3,}|…{1,}|—{2,}|_{2,}/, word);
  return out;
}
