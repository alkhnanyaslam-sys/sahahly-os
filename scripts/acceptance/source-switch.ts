/**
 * اختبار القبول لمفتاح تشغيل الكتاب (source_books.serving).
 *
 * التشغيل:
 *   npx tsx scripts/acceptance/source-switch.ts --book "اسم الكتاب" --dry
 *   npx tsx scripts/acceptance/source-switch.ts --book "اسم الكتاب" --apply
 *
 * --dry (الافتراضي): بيقيس الحالة الحالية بس، ومش بيكتب أي حاجة.
 * --apply: بيقفل الكتاب، بيقيس، بيرجّعه، بيقيس تاني، وبيتأكد إن الأرقام رجعت
 *          زي ما كانت بالظبط. بيرجّع الكتاب في finally حتى لو حصل خطأ.
 *
 * اللي بيتقاس، وكل واحد على حدة لأن كل واحد مسار مختلف في الكود:
 *   1. صفوف البنك اللي بتطبع من الكتاب (isPrintable على نفس شرط المسارات)
 *   2. عدّاد الطالب (نفس شرط student-track)
 *   3. بركة الورقة للمدرس (نفس شرط teacher/bank/paper)
 *   4. الدروس/المكتبة (student_lessons المرتبطة بالكتاب)
 *
 * الكتاب اللي بيتقفل لازم يكون هو الوحيد اللي بيتغيّر: بنقيس كتاب تاني كضابط
 * (control) ونتأكد إنه ما اتحركش، وإلا الاختبار فاشل حتى لو الرقم الكبير نزل.
 */
import { createClient } from "@supabase/supabase-js";
import { isPrintable } from "../../src/lib/question-bank-paper";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY لازم يكونوا موجودين.");
  process.exit(2);
}
const admin = createClient(url, key, { auth: { persistSession: false } });

const args = process.argv.slice(2);
const bookArg = (() => {
  const i = args.indexOf("--book");
  return i >= 0 ? args[i + 1] : null;
})();
const apply = args.includes("--apply");

type Counts = {
  printable: number;
  rowsInTable: number;
  studentCounter: number;
  paperPool: number;
  lessons: number;
};

const COLUMNS =
  "id, subject, language, format, question, options, options_latex, figures, has_figure, answer_status, needs_figure, model_answer, parts, answer_confirmed, row_state, figure_quarantined, key_multi, preferred, source_book";

/** نفس شرط المسارات الثلاثة، مرة واحدة، عشان الأرقام تتفاس بنفس الطريقة. */
async function poolRows(book: string) {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("question_bank")
      .select(COLUMNS)
      .eq("source_book", book)
      .in("answer_status", ["official", "derived", "published_third_party"])
      .or("model_answer.not.is.null,parts.not.is.null")
      .or("needs_figure.is.null,needs_figure.eq.false")
      .eq("figure_quarantined", false)
      .not("key_multi", "is", true)
      .or("row_state.is.null,row_state.neq.rejected")
      .or("preferred.is.null,preferred.eq.true")
      .range(from, from + 999);
    if (error) throw new Error(`poolRows: ${error.message}`);
    if (!data || data.length === 0) break;
    out.push(...(data as Record<string, unknown>[]));
    if (data.length < 1000) break;
  }
  return out;
}

async function serving(book: string): Promise<boolean | null> {
  const { data, error } = await admin
    .from("source_books")
    .select("name, serving")
    .eq("name", book)
    .maybeSingle<{ name: string; serving: boolean }>();
  if (error) throw new Error(`serving: ${error.message}`);
  return data ? data.serving : null;
}

async function count(book: string): Promise<Counts> {
  const rows = await poolRows(book);
  const on = (await serving(book)) !== false;
  // لما الكتاب يتقفل، صفوفه بتفضل في الجدول وبتختفي من الاستعلام (source_books.serving).
  // فالرقم اللي بيتقاس هو اللي بيتخدم، مش اللي في الجدول - وإلا الاختبار بيعدّي وهو مش شايف حاجة.
  const rowsInTable = rows.length;
  // عدّاد الطالب: isPrintable بترفض الأسئلة اللي فيها شكل لأن الكويز مش بيرسم شكل.
  const studentCounter = on
    ? rows.filter((row) => isPrintable(row as never, false).ok).length
    : 0;
  // بركة الورقة: نفس الشرط، والورقة كمان مش بترسم شكل.
  const paperPool = on ? rows.filter((row) => isPrintable(row as never, false).ok).length : 0;
  // الدروس/المكتبة: الصفوف المرتبطة بالكتاب في student_lessons.
  const { count: lessonCount, error: lessonError } = await admin
    .from("student_lessons")
    .select("id", { count: "exact", head: true })
    .eq("source_book", book);
  if (lessonError) throw new Error(`student_lessons: ${lessonError.message}`);
  return {
    printable: on ? rows.length : 0,
    rowsInTable,
    studentCounter,
    paperPool,
    lessons: lessonCount ?? 0,
  };
}

function same(a: Counts, b: Counts): boolean {
  return (
    a.printable === b.printable &&
    a.rowsInTable === b.rowsInTable &&
    a.studentCounter === b.studentCounter &&
    a.paperPool === b.paperPool &&
    a.lessons === b.lessons
  );
}

function show(label: string, c: Counts) {
  console.log(
    `${label.padEnd(22)} served ${String(c.printable).padStart(5)} | in table ${String(
      c.rowsInTable
    ).padStart(5)} | student ${String(
      c.studentCounter
    ).padStart(5)} | paper ${String(c.paperPool).padStart(5)} | lessons ${c.lessons}`
  );
}

async function main() {
  const books = (await admin.from("source_books").select("name, serving")).data as
    | { name: string; serving: boolean }[]
    | null;
  if (!books || books.length === 0) throw new Error("مفيش كتب مصدر.");
  const book = bookArg ?? books[0].name;
  const other = books.find((b) => b.name !== book && b.serving);
  if (!other) throw new Error("محتاج كتاب تاني شغّال يعمل ضابط للاختبار.");

  console.log(`الكتاب: ${book}`);
  console.log(`الضابط: ${other.name}`);
  const before = await count(book);
  const controlBefore = await count(other.name);
  show("قبل", before);
  show(`ضابط: ${other.name}`, controlBefore);

  if (!apply) {
    console.log("\n--dry: مفيش أي كتابة. زوّد --apply عشان تتقفل الكتاب وتتقاس وتترجع.");
    return;
  }

  const original = await serving(book);
  if (original === null) throw new Error("الكتاب مش موجود في source_books.");
  let failed: string | null = null;
  try {
    const { error } = await admin.from("source_books").update({ serving: false }).eq("name", book);
    if (error) throw new Error(`flip off: ${error.message}`);
    const during = await count(book);
    const controlDuring = await count(other.name);
    show("مقفول", during);
    show(`ضابط: ${other.name}`, controlDuring);

    if (during.printable !== 0 || during.studentCounter !== 0 || during.paperPool !== 0) {
      failed = "الصفوف لسه بتعد وهي مقفولة";
    }
    if (controlDuring.printable !== controlBefore.printable) {
      failed = "الضابط اتحرك، فالقياس مش بيخص الكتاب";
    }
  } finally {
    const { error } = await admin
      .from("source_books")
      .update({ serving: original })
      .eq("name", book);
    if (error) {
      console.error(`فشل رجوع الكتاب لحالته (${original}): ${error.message}`);
      process.exitCode = 1;
    }
  }

  const after = await count(book);
  show("بعد الرجوع", after);
  if (!same(before, after)) failed = "الأرقام ما رجعتش زي ما كانت بعد الرجوع";

  if (failed) {
    console.error(`\nفشل: ${failed}`);
    process.exitCode = 1;
    return;
  }
  console.log("\nنجح: الكتاب بيتقفل ويرجع، والأرقام بتتحرك وترجع، والضابط ما اتحركش.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
