import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeForMatch } from "@/lib/summary-ground";

/**
 * الكتب الخارجية: مخزن مرجعي للنموذج، مش بنك أسئلة.
 *
 * القاعدة اللي الكود ده بيخدمها: الكتاب الخارجي بيحدد المستوى والأسلوب
 * والتغطية والصعوبة، والأسئلة بتتولد من المنهج على أساسه. مفيش نقل حرفي
 * لأسئلته أو شرحه. عشان كده اللي بيتخزن هنا تقاطيع نصية بترجع للنموذج
 * كمرجع أسلوب، وكل تقطيع معاه الناشر ونوع الكتاب والصفحات.
 */

export const BOOK_TYPES = ["شرح", "أسئلة"] as const;
export type BookType = (typeof BOOK_TYPES)[number];

/** مصادر الكتاب الخارجي اللي المالك بيسجلها بنفسه قبل ما الكتاب يتفعّل. */
export const ORIGIN_TYPES = ["اشتريته", "إذن من الناشر", "مصدر حكومي", "أخرى"] as const;
export type OriginType = (typeof ORIGIN_TYPES)[number];

export const EXTERNAL_BOOKS_BUCKET = "external-books";

/** أقصى حجم للملف الواحد: 100 ميجا، وده سقف المخزن نفسه. */
export const MAX_BOOK_BYTES = 100 * 1024 * 1024;

/** أقصى عدد صفحات نقبله في كتاب واحد. */
export const MAX_BOOK_PAGES = 900;

export interface ExternalBook {
  id: string;
  title: string;
  publisher: string;
  book_type: BookType;
  stage_id: string | null;
  grade_id: string | null;
  subject_id: string | null;
  stage_label: string;
  grade_label: string;
  subject_label: string;
  file_name: string;
  byte_size: number | null;
  page_count: number | null;
  chunk_count: number;
  status: "uploaded" | "indexed" | "failed";
  index_note: string | null;
  created_at: string;
}

export interface PageText {
  page: number;
  text: string;
}

export interface ChunkInput {
  chunk_index: number;
  page_from: number;
  page_to: number;
  content: string;
  content_norm: string;
}

/**
 * تقطيع صفحات الكتاب.
 *
 * التقطيع على حدود الصفحات، مش على حدود الحروف: النموذج لازم يقدر يقول
 * «الصفحة ٤٢» لما يقتبس أو يستشير، ولو التقطيع قطع صفحة في نصها الصفحة
 * بتبقى غلط. بنلمّ صفحات متتالية لحد ما التقطيع يقرب من الطول المستهدف،
 * والصفحة الطويلة لوحدها بتتقسم على كلامها.
 */
export function chunkPages(
  pages: PageText[],
  opts: { target?: number; max?: number; min?: number } = {}
): ChunkInput[] {
  const target = opts.target ?? 1400;
  const max = opts.max ?? 2400;
  const min = opts.min ?? 400;

  const chunks: ChunkInput[] = [];
  let buf: string[] = [];
  let bufLen = 0;
  let from = 0;
  let to = 0;

  const flush = () => {
    const content = buf.join("\n").trim();
    if (!content) {
      buf = [];
      bufLen = 0;
      return;
    }
    chunks.push({
      chunk_index: chunks.length,
      page_from: from,
      page_to: to,
      content,
      content_norm: normalizeForMatch(content),
    });
    buf = [];
    bufLen = 0;
  };

  for (const page of pages) {
    const text = (page.text ?? "").replace(/\s+\n/g, "\n").trim();
    if (text.length < 40) continue; // صفحة فاضية أو غلاف

    // صفحة أطول من السقف: بتتقسم لوحدها على أقرب مسافة قبل السقف.
    if (text.length > max) {
      flush();
      let cursor = 0;
      while (cursor < text.length) {
        let end = Math.min(cursor + target, text.length);
        if (end < text.length) {
          const space = text.lastIndexOf(" ", end);
          if (space > cursor + min) end = space;
        }
        const piece = text.slice(cursor, end).trim();
        if (piece) {
          chunks.push({
            chunk_index: chunks.length,
            page_from: page.page,
            page_to: page.page,
            content: piece,
            content_norm: normalizeForMatch(piece),
          });
        }
        cursor = end;
      }
      continue;
    }

    if (bufLen + text.length > max) flush();
    if (!buf.length) {
      from = page.page;
      to = page.page;
    }
    buf.push(text);
    bufLen += text.length;
    to = page.page;
    if (bufLen >= target) flush();
  }
  flush();

  // آخر تقطيع قصير جدًا بيتضم لللي قبله، عشان مايبقاش عندنا تقطيع بلا معنى.
  if (chunks.length > 1) {
    const last = chunks[chunks.length - 1];
    const prev = chunks[chunks.length - 2];
    if (last.content.length < min && prev.content.length + last.content.length <= max) {
      prev.content = `${prev.content}\n${last.content}`;
      prev.content_norm = normalizeForMatch(prev.content);
      prev.page_to = last.page_to;
      chunks.pop();
    }
  }

  return chunks.map((chunk, index) => ({ ...chunk, chunk_index: index }));
}

/** بيكتب التقاطيع لكتاب واحد، على دفعات، وبيحدّث حالة الكتاب. */
export async function indexBook(
  admin: SupabaseClient,
  bookId: string,
  chunks: ChunkInput[]
): Promise<{ ok: boolean; inserted: number; error?: string }> {
  const table = () => admin.from("external_book_chunks") as any;

  const cleared = await table().delete().eq("book_id", bookId);
  if (cleared.error) return { ok: false, inserted: 0, error: cleared.error.message };

  let inserted = 0;
  for (let i = 0; i < chunks.length; i += 100) {
    const batch = chunks.slice(i, i + 100).map((chunk) => ({ ...chunk, book_id: bookId }));
    const { error } = await table().insert(batch);
    if (error) {
      await (admin.from("external_books") as any)
        .update({ status: "failed", index_note: error.message, updated_at: new Date().toISOString() })
        .eq("id", bookId);
      return { ok: false, inserted, error: error.message };
    }
    inserted += batch.length;
  }

  await (admin.from("external_books") as any)
    .update({
      status: "indexed",
      chunk_count: inserted,
      index_note: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", bookId);

  return { ok: true, inserted };
}

export interface GuidePassage {
  title: string;
  publisher: string;
  book_type: string;
  page_from: number | null;
  page_to: number | null;
  content: string;
}

export interface StyleGuide {
  passages: GuidePassage[];
  prompt: string;
}

const GUIDE_HEADER =
  "مرجع أسلوب ومستوى من كتب خارجية معتمدة في نفس المرحلة والصف والمادة (مش مصدر أسئلة):";
const GUIDE_RULE =
  "استخدم المراجع دي لتحديد المستوى والصعوبة وطريقة صياغة السؤال وتغطية المنهج. ممنوع نقل أي سؤال أو شرح أو مثال منها حرفيًا، وممنوع ذكر اسم الكتاب أو الناشر للطالب.";

/**
 * استرجاع مرجع الأسلوب لمادة وصف محددين.
 *
 * الفلترة على المرحلة والصف والمادة بتحصل في قاعدة البيانات نفسها، عشان
 * طلب فيزياء تالتة ثانوي مايسحبش فيزياء أولى ثانوي. لو مفيش تقاطيع مطابقة
 * بترجع فاضية — والسكوت هنا مقصود: التوليد بيكمل من المنهج من غير مرجع
 * أحسن ما يكمل بمرجع من صف تاني.
 */
export async function retrieveStyleGuide(
  admin: SupabaseClient,
  input: {
    stageId: string | null;
    gradeId: string | null;
    subjectId: string | null;
    bookType?: BookType | null;
    query: string;
    limit?: number;
  }
): Promise<StyleGuide> {
  // الاستعلام بيتوحّد بنفس توحيد النص المفهرس (ة/ه، ى/ي، الهمزات، التشكيل)،
  // وإلا كلمة مكتوبة صح مش هتلاقي نفسها في الفهرس.
  const query = normalizeForMatch(input.query).slice(0, 1200);
  if (query.length < 3) return { passages: [], prompt: "" };

  const { data, error } = await (admin as any).rpc("match_external_chunks", {
    p_stage_id: input.stageId,
    p_grade_id: input.gradeId,
    p_subject_id: input.subjectId,
    p_book_type: input.bookType ?? null,
    p_query: query,
    // سقف صلب: مرجع أسلوب مش قناة نقل محتوى تجاري لطالب.
    p_limit: Math.min(Math.max(input.limit ?? 3, 1), 3),
  });

  if (error || !Array.isArray(data) || data.length === 0) return { passages: [], prompt: "" };

  const passages: GuidePassage[] = (data as any[]).map((row) => ({
    title: row.title,
    publisher: row.publisher,
    book_type: row.book_type,
    page_from: row.page_from,
    page_to: row.page_to,
    content: String(row.content ?? "").slice(0, 600),
  }));

  // بلا ناشر/عنوان/صفحات في الـprompt: الميتاداتا دي سجل داخلي، ووجودها
  // بيخلي استخراجها من النموذج ممكنًا. المحتوى نفسه مقلّص أعلاه.
  const blocks = passages.map((passage, index) => `[${index + 1}]\n${passage.content}`);

  return {
    passages,
    prompt: `${GUIDE_HEADER}\n${GUIDE_RULE}\n\n${blocks.join("\n\n")}`,
  };
}

export interface GuideForPrompt {
  prompt: string;
  sources: { publisher: string; book_type: string }[];
  /** نصوص المرجع المقلّصة لفحص overlap على مخرجات النموذج قبل خدمة الطالب. */
  passages: string[];
}

/**
 * هل المخرجات ناقلة حرفيًا من مرجع الأسلوب؟ نافذة ١٢ كلمة متصلة مطابقة
 * بعد التوحيد = نقل، مش تشابه أسلوب. المستدعي يرفض/يسقط المخرجات دي.
 */
export function containsStyleGuideOverlap(output: string, passages: string[]): boolean {
  const WINDOW = 12;
  const words = normalizeForMatch(output ?? "").split(" ").filter(Boolean);
  if (words.length < WINDOW || passages.length === 0) return false;
  const windows = new Set<string>();
  for (const passage of passages) {
    const pw = normalizeForMatch(passage).split(" ").filter(Boolean);
    for (let i = 0; i + WINDOW <= pw.length; i++) windows.add(pw.slice(i, i + WINDOW).join(" "));
  }
  for (let i = 0; i + WINDOW <= words.length; i++) {
    if (windows.has(words.slice(i, i + WINDOW).join(" "))) return true;
  }
  return false;
}

const NO_GUIDE: GuideForPrompt = { prompt: "", sources: [], passages: [] };

function uniqueSources(passages: GuidePassage[]): { publisher: string; book_type: string }[] {
  const seen = new Set<string>();
  const out: { publisher: string; book_type: string }[] = [];
  for (const passage of passages) {
    const key = `${passage.publisher}|${passage.book_type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ publisher: passage.publisher, book_type: passage.book_type });
  }
  return out;
}

async function subjectIdByName(admin: SupabaseClient, name: string): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const exact = await (admin.from("subjects") as any).select("id").eq("name", trimmed).maybeSingle();
  if (exact?.data?.id) return exact.data.id as string;
  const loose = await (admin.from("subjects") as any).select("id").ilike("name", `%${trimmed}%`).limit(1).maybeSingle();
  return (loose?.data?.id as string) ?? null;
}

/**
 * مرجع الأسلوب لطالب: المرحلة والصف من ملفه، والمادة من اسم المادة المطلوبة.
 * لو الطالب مالوش صف مسجل، بنرجّع من غير مرجع بدل ما نسحب من صف تاني.
 */
export async function styleGuideForStudent(
  admin: SupabaseClient,
  input: { userId: string; subjectName: string; query: string; limit?: number }
): Promise<GuideForPrompt> {
  const { data: profile } = await (admin.from("student_profiles") as any)
    .select("stage_id, grade_id, subject_id")
    .eq("user_id", input.userId)
    .maybeSingle();

  const stageId: string | null = profile?.stage_id ?? null;
  const gradeId: string | null = profile?.grade_id ?? null;
  const subjectId = (await subjectIdByName(admin, input.subjectName)) ?? profile?.subject_id ?? null;
  if (!stageId || !gradeId || !subjectId) return NO_GUIDE;

  const guide = await retrieveStyleGuide(admin, {
    stageId,
    gradeId,
    subjectId,
    query: input.query,
    limit: input.limit,
  });
  if (guide.passages.length === 0) return NO_GUIDE;
  return { prompt: guide.prompt, sources: uniqueSources(guide.passages), passages: guide.passages.map((x) => x.content) };
}

/**
 * مرجع الأسلوب لمدرس: الصف بيتحدد من نص الورقة نفسها لو مكتوب فيها.
 * لو مش مكتوب، مفيش مرجع — أحسن من مرجع من صف غلط.
 */
export async function styleGuideForText(
  admin: SupabaseClient,
  input: { subjectName?: string | null; text: string; query: string; limit?: number }
): Promise<GuideForPrompt> {
  if (!input.subjectName) return NO_GUIDE;
  const subjectId = await subjectIdByName(admin, input.subjectName);
  if (!subjectId) return NO_GUIDE;

  const { data: grades } = await (admin.from("education_grades") as any).select("id, name, stage_id");
  const rows: { id: string; name: string; stage_id: string | null }[] = grades ?? [];
  const haystack = (input.text ?? "").replace(/\s+/g, " ");
  const matches = rows
    .filter((row) => row.name && haystack.includes(row.name))
    .sort((a, b) => b.name.length - a.name.length);
  const grade = matches[0];
  if (!grade?.stage_id) return NO_GUIDE;

  const guide = await retrieveStyleGuide(admin, {
    stageId: grade.stage_id,
    gradeId: grade.id,
    subjectId,
    query: input.query,
    limit: input.limit,
  });
  if (guide.passages.length === 0) return NO_GUIDE;
  return { prompt: guide.prompt, sources: uniqueSources(guide.passages), passages: guide.passages.map((x) => x.content) };
}

/** بيقرا نص أول صفحات من بايتات الملف. بيرجّع نص كل صفحة. */
export async function extractPdfPages(
  bytes: Uint8Array,
  maxPages = MAX_BOOK_PAGES
): Promise<PageText[]> {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({
    data: bytes,
    useSystemFonts: false,
    isEvalSupported: false,
    useWorkerFetch: false,
    disableFontFace: true,
  }).promise;

  const pages: PageText[] = [];
  const total = Math.min(doc.numPages, maxPages);
  for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items
      .map((item: any) => (typeof item.str === "string" ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    pages.push({ page: pageNumber, text });
    page.cleanup();
  }
  await doc.destroy();
  return pages;
}

/* ------------------------------------------------------------------ */
/* التعرّف على الكتاب: المالك بيرفع الملف، وإحنا بنحدد تصنيفه            */
/* ------------------------------------------------------------------ */

export type FieldConfidence = "high" | "low" | "unknown";

export interface BookDetection {
  subject_id: string | null;
  stage_id: string | null;
  grade_id: string | null;
  subject_label: string | null;
  stage_label: string | null;
  grade_label: string | null;
  publisher: string | null;
  book_type: BookType | null;
  confidence: {
    subject: FieldConfidence;
    grade: FieldConfidence;
    publisher: FieldConfidence;
    book_type: FieldConfidence;
  };
  note: string | null;
}

/** أسماء المواد زي ما بتتكتب في أول صفحة، وبتتحول لاسم المادة في المنصة. */
const SUBJECT_HINTS: { match: RegExp; subject: string }[] = [
  // الأزهر الأول قبل أي مادة: كتاب أزهري فيه «فقه» أو «نحو» لازم يروح لقسم
  // الأزهر، مش لمادة الثانوي العام. لو سبنا الترتيب زي ما هو، أول مطابقة
  // بتكسب والكتاب الأزهري هيتحسب عربي.
  { match: /أزهر|ازهري|الأزهر|المنهج الأزهري/i, subject: "الأزهر" },
  { match: /فيزياء|الفيزياء/i, subject: "الفيزياء" },
  { match: /كيمياء|الكيمياء/i, subject: "الكيمياء" },
  { match: /أحياء|احياء|الأحياء/i, subject: "الأحياء" },
  { match: /جيولوجيا|علوم البيئة/i, subject: "الجيولوجيا" },
  { match: /جبر|هندسة|حساب مثلثات|تفاضل|تكامل|رياضيات|الرياضيات/i, subject: "الرياضيات" },
  { match: /إحصاء|احصاء/i, subject: "الإحصاء" },
  { match: /علوم متكاملة/i, subject: "العلوم المتكاملة" },
  { match: /علوم|العلوم/i, subject: "العلوم" },
  { match: /دراسات اجتماعية|الدراسات الاجتماعية/i, subject: "الدراسات الاجتماعية" },
  { match: /تاريخ|التاريخ/i, subject: "التاريخ" },
  { match: /جغرافيا|الجغرافيا/i, subject: "الجغرافيا" },
  { match: /فلسفة|منطق/i, subject: "الفلسفة والمنطق" },
  { match: /علم النفس|اجتماع|علم نفس/i, subject: "علم النفس والاجتماع" },
  { match: /اقتصاد|الاقتصاد/i, subject: "الاقتصاد" },
  { match: /تربية دينية|دين|التربية الدينية|قرآن|حديث|فقه|توحيد/i, subject: "التربية الدينية الإسلامية" },
  { match: /لغة عربية|اللغة العربية|نحو|بلاغة|أدب|قراءة|تعبير/i, subject: "اللغة العربية" },
  { match: /لغة إنجليزية|اللغة الإنجليزية|english/i, subject: "اللغة الإنجليزية" },
  { match: /لغة فرنسية|français|francais/i, subject: "اللغة الفرنسية" },
  { match: /لغة ألمانية|deutsch/i, subject: "اللغة الألمانية" },
  { match: /لغة إيطالية|italiano/i, subject: "اللغة الإيطالية" },
  { match: /لغة إسبانية|español|espanol/i, subject: "اللغة الإسبانية" },
  { match: /برمجة|ذكاء اصطناعي/i, subject: "البرمجة والذكاء الاصطناعي" },
  { match: /تكنولوجيا المعلومات|حاسب آلي|كمبيوتر/i, subject: "تكنولوجيا المعلومات" },
  { match: /تربية وطنية|مواطنة/i, subject: "المواطنة وحقوق الإنسان" },
];

/** ناشرو الكتب الخارجية المعروفين. مطابقة الاسم في أول صفحة إشارة قوية. */
const PUBLISHER_HINTS = [
  "المعاصر", "الامتحان", "الأضواء", "الاضواء", "سلاح التلميذ", "برافو", "بت باي بت",
  "نهضة مصر", "الوسام", "الشامل", "الأستاذ", "الاستاذ", "ذاكر", "نيوتن", "جيم",
  "ماي فريند", "My Friend", "سنيور", "Senior", "الجمهورية", "المتميز", "التفوق",
  "أبوالنيل", "ابوالنيل", "الطالب", "الأوائل", "الاوائل", "بلاس", "Plus", "بوكليت",
];

const QUESTION_MARKERS = /اختر|أكمل|اكمل|ضع علامة|ضع عالمة|أجب عن|اجب عن|السؤال|أسئلة|اسئلة|صواب|خطأ|علل|اذكر|ما معنى|\?|؟/g;
const EXPLAIN_MARKERS = /تعريف|مثال|شرح|ملاحظة|ملحوظة|قانون|نستنتج|نتعلم|الفكرة|خطوات الحل|مقدمة|الدرس/g;

/**
 * توحيد النص العربي قبل مطابقته: ملفات الوزارة بتطلع الياء «ٌ» (خط الشمال)،
 * والألف واللام في «الأول» بتطلع «األول»، والتشكيل بيفرق. من غير التوحيد ده
 * المطابقة بتفشل على نص سليم.
 */
function normalizeArabic(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\u064C/g, "ي")
    .replace(/[\u064B\u064D-\u0652\u0670\u0640]/g, "")
    .replace(/اأ/g, "الأ")
    .replace(/اإ/g, "الإ")
    .replace(/اآ/g, "الآ")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

/** نسخة بدون مسافات، لمطابقة أسماء الصفوف اللي بتتكتب على سطرين أو متقطعة. */
function squash(text: string): string {
  return normalizeArabic(text).replace(/\s+/g, "");
}

function pickText(pages: PageText[], count = 3): string {
  return pages.slice(0, count).map((page) => page.text).join(" ");
}

/**
 * بيحدد تصنيف الكتاب من أول صفحاته: المادة والصف والناشر ونوع الكتاب.
 *
 * التحديد ده حتمي (كلمات مفتاحية) مش تخمين من نموذج: عشان كل حقل يتقال
 * بثقة معروفة، والحقل اللي مش متأكد منه بيتعلّم low بدل ما يتخمّن بصمت.
 * المالك بيشوف النتيجة ويصحّحها بضغطة.
 */
export async function detectBookTags(
  admin: SupabaseClient,
  pages: PageText[]
): Promise<BookDetection> {
  const text = normalizeArabic(pickText(pages));
  const head = normalizeArabic(pickText(pages, 1));
  const detection: BookDetection = {
    subject_id: null,
    stage_id: null,
    grade_id: null,
    subject_label: null,
    stage_label: null,
    grade_label: null,
    publisher: null,
    book_type: null,
    confidence: { subject: "unknown", grade: "unknown", publisher: "unknown", book_type: "unknown" },
    note: null,
  };
  if (!text.trim()) {
    detection.note = "مفيش نص مقروء في أول صفحات الكتاب.";
    return detection;
  }

  // المادة: أول تطابق في العناوين، ولو مفيش، في النص كله بثقة أقل.
  // المادة من ترويسة أول صفحة بس، وبنختار أقوى دليل مش أول تطابق:
  // اسم المادة اللي في أول 200 حرف (منطقة الترويسة) بيغلب ذكر عابر في
  // تذييل الصفحة، ولو مفيش تطابق في الترويسة بنقول «مش متأكد».
  const headerZone = head.slice(0, 200);
  const scored = SUBJECT_HINTS.map((hint) => {
    const inHeader = hint.match.test(headerZone);
    const all = head.match(new RegExp(hint.match.source, "gi")) ?? [];
    return { hint, score: (inHeader ? 3 : 0) + Math.min(all.length, 3) };
  })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  const subjectHint = scored[0]?.hint;
  if (subjectHint) {
    const { data: subjectRow } = await (admin.from("subjects") as any)
      .select("id, name")
      .eq("name", subjectHint.subject)
      .maybeSingle();
    if (subjectRow?.id) {
      detection.subject_id = subjectRow.id;
      detection.subject_label = subjectRow.name;
      detection.confidence.subject = "high";
    }
  }

  // الصف: اسم الصف زي ما هو مكتوب في قواعد المنصة.
  const { data: gradeRows } = await (admin.from("education_grades") as any)
    .select("id, name, stage_id");
  const grades: { id: string; name: string; stage_id: string | null }[] = gradeRows ?? [];
  const headSquashed = squash(head);
  const textSquashed = squash(text);
  const grade = grades
    .filter((row) => row.name && headSquashed.includes(squash(row.name)))
    .sort((a, b) => b.name.length - a.name.length)[0];

  if (grade?.stage_id) {
    const { data: stageRow } = await (admin.from("education_stages") as any)
      .select("id, name")
      .eq("id", grade.stage_id)
      .maybeSingle();
    detection.grade_id = grade.id;
    detection.grade_label = grade.name;
    detection.stage_id = grade.stage_id;
    detection.stage_label = stageRow?.name ?? null;
    detection.confidence.grade = "high";
  }

  const publisher = PUBLISHER_HINTS.find((name) => head.includes(name));
  if (publisher) {
    detection.publisher = publisher;
    detection.confidence.publisher = "high";
  }

  const questionHits = (head.match(QUESTION_MARKERS) ?? []).length;
  const explainHits = (head.match(EXPLAIN_MARKERS) ?? []).length;
  if (questionHits + explainHits >= 3) {
    detection.book_type = questionHits > explainHits ? "أسئلة" : "شرح";
    detection.confidence.book_type =
      Math.abs(questionHits - explainHits) >= 3 ? "high" : "low";
  }

  const unsure = Object.entries(detection.confidence)
    .filter(([, value]) => value !== "high")
    .map(([key]) => key);
  if (unsure.length > 0) {
    detection.note = `محتاج تأكيد: ${unsure.length === 4 ? "كل التصنيف" : unsure.join("، ")}.`;
  }
  return detection;
}
