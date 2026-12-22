import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * مكتبة الوزارة: كتب الطالب الرسمية.
 *
 * الصفوف مش مكتوبة في الكود: بتتقري من جدول library_books، واللي اتملى من
 * فهارس الوزارة نفسها. كل كتاب بيفتح على ملف الوزارة الأصلي — إحنا مش
 * بنستضيف نسخة، عشان الطالب يقرا النسخة الرسمية اللي بتتحدث.
 */

export interface LibraryBook {
  id: string;
  title: string;
  subject: string;
  variant: string | null;
  url: string;
  fileName: string;
}

export interface LibrarySubject {
  subject: string;
  books: LibraryBook[];
}

export interface LibraryGrade {
  key: string;
  label: string;
  subjects: LibrarySubject[];
  total: number;
}

export interface LibraryStage {
  key: string;
  label: string;
  grades: LibraryGrade[];
  total: number;
}

export interface LibraryIndex {
  section: string;
  indexUrl: string;
  rowCount: number | null;
  status: string;
  lastCheckedAt: string | null;
  httpStatus: number | null;
}

/** ترتيب المراحل زي ما الطالب بيعرفها، مش زي ما الوزارة بترتبها أبجديًا. */
const STAGE_ORDER = ["الابتدائية", "الإعدادية", "الثانوية"];

/** أسماء المراحل في فهارس الوزارة غير أسماء الموقع، والاتنين واحد. */
export const STAGE_ALIASES: Record<string, string> = {
  "ابتدائي": "الابتدائية",
  "إعدادي": "الإعدادية",
  "ثانوي": "الثانوية",
};

export const TERM_LABELS: Record<string, string> = {
  Term1: "الفصل الدراسي الأول",
  Term2: "الفصل الدراسي الثاني",
};

export const LIBRARY_SOURCE_NOTE =
  "الكتب دي بتفتح من موقع الوزارة نفسه، مش نسخة عندنا. لو الوزارة حدّثت الملف، اللي بيفتح من هنا هو الملف المحدّث.";

export const LIBRARY_REFRESH_NOTE =
  "قايمة الكتب متجمّعة من فهارس الوزارة الأربعة. موقع الوزارة بيرفض أي طلب من سيرفر (403)، فالتحديث بيتم من متصفح، والصفوف المحفوظة هنا هي آخر قراءة ناجحة.";

function stageRank(label: string): number {
  const i = STAGE_ORDER.indexOf(label);
  return i === -1 ? STAGE_ORDER.length : i;
}

/**
 * بيقرا الكتب والفهارس ويبني الشجرة: مرحلة، جوّاها صف، جوّاها مادة، جوّاها كتب.
 * الصفوف بترتيب grades.sort_order بتاع الموقع، والمواد أبجديًا بالعربي.
 */
async function loadLibraryTree(): Promise<{
  stages: LibraryStage[];
  indexes: LibraryIndex[];
  total: number;
}> {
  const admin = createAdminClient();

  // صفحات صريحة: سقف PostgREST ألف صف، والاستعلام الواحد كان بيقتطع
  // المكتبة بصمت لو الكتب عدّت الألف.
  const loadBooks = async () => {
    const rows: unknown[] = [];
    for (let from = 0; from < 20000; from += 1000) {
      const page = await admin
        .from("library_books")
        .select("id, title, subject, subject_variant, url, file_name, grade_label, grade_id, stage_label")
        .order("id", { ascending: true })
        .range(from, from + 999)
        .abortSignal(AbortSignal.timeout(8000));
      if (page.error) return page;
      rows.push(...(page.data ?? []));
      if (!page.data || page.data.length < 1000) break;
    }
    return { data: rows, error: null };
  };

  const [booksResult, gradesResult, indexesResult] = await Promise.all([
    loadBooks(),
    admin
      .from("education_grades")
      .select("id, name, sort_order, stage_id")
      .abortSignal(AbortSignal.timeout(8000)),
    admin
      .from("library_indexes")
      .select("section, index_url, row_count, status, last_checked_at, http_status")
      .order("created_at", { ascending: true })
      .abortSignal(AbortSignal.timeout(8000)),
  ]);

  if (booksResult.error || gradesResult.error || indexesResult.error) {
    throw new Error("library tree load failed");
  }

  type BookRow = {
    id: string;
    title: string;
    subject: string;
    subject_variant: string | null;
    url: string;
    file_name: string;
    grade_label: string;
    stage_label: string;
  };
  type IndexRow = {
    section: string;
    index_url: string;
    row_count: number | null;
    status: string;
    last_checked_at: string | null;
    http_status: number | null;
  };
  type GradeRow = { name: string; sort_order: number | null };

  const books = (booksResult.data ?? []) as unknown as BookRow[];
  const gradeRank = new Map<string, number>();
  for (const g of (gradesResult.data ?? []) as unknown as GradeRow[]) {
    gradeRank.set(g.name, g.sort_order ?? 0);
  }

  const stages = new Map<string, Map<string, Map<string, LibraryBook[]>>>();

  for (const row of books) {
    // كتاب من غير رابط ملف صالح ما يتعرضش كأنه جاهز للفتح.
    let bookUrl: URL;
    try {
      bookUrl = new URL(row.url);
    } catch {
      continue;
    }
    if (bookUrl.protocol !== "https:") continue;
    const stageLabel = row.stage_label ?? "غير محددة";
    const gradeLabel = row.grade_label ?? "غير محدد";
    const subject = row.subject ?? "مواد أخرى";
    const book: LibraryBook = {
      id: row.id,
      title: row.title,
      subject,
      variant: row.subject_variant ?? null,
      url: row.url,
      fileName: row.file_name,
    };
    const stage = stages.get(stageLabel) ?? new Map<string, Map<string, LibraryBook[]>>();
    stages.set(stageLabel, stage);
    const grade = stage.get(gradeLabel) ?? new Map<string, LibraryBook[]>();
    stage.set(gradeLabel, grade);
    const list = grade.get(subject) ?? [];
    grade.set(subject, list);
    list.push(book);
  }

  const tree: LibraryStage[] = [...stages.entries()]
    .sort((a, b) => stageRank(a[0]) - stageRank(b[0]) || a[0].localeCompare(b[0], "ar"))
    .map(([label, gradeMap]) => {
      const grades: LibraryGrade[] = [...gradeMap.entries()]
        .sort(
          (a, b) =>
            (gradeRank.get(a[0]) ?? 99) - (gradeRank.get(b[0]) ?? 99) ||
            a[0].localeCompare(b[0], "ar")
        )
        .map(([gradeLabel, subjectMap]) => {
          const subjects: LibrarySubject[] = [...subjectMap.entries()]
            .sort((a, b) => a[0].localeCompare(b[0], "ar"))
            .map(([subject, list]) => ({ subject, books: list }));
          return {
            key: `${label}/${gradeLabel}`,
            label: gradeLabel,
            subjects,
            total: subjects.reduce((sum, s) => sum + s.books.length, 0),
          };
        });
      return {
        key: label,
        label,
        grades,
        total: grades.reduce((sum, g) => sum + g.total, 0),
      };
    });

  const indexes: LibraryIndex[] = ((indexesResult.data ?? []) as unknown as IndexRow[]).map((row) => ({
    section: row.section,
    indexUrl: row.index_url,
    rowCount: row.row_count ?? null,
    status: row.status ?? "seeded",
    lastCheckedAt: row.last_checked_at ?? null,
    httpStatus: row.http_status ?? null,
  }));

  return { stages: tree, indexes, total: tree.reduce((sum, stage) => sum + stage.total, 0) };
}

// شجرة المكتبة مرجعية نادرة التغيير وكانت بتتقرا بـ٣ استعلامات في كل
// فتح (الصفحة علّقت ٣٠ ثانية وقت إشباع القاعدة): Data Cache ساعة.
export const libraryTree = unstable_cache(loadLibraryTree, ["library-tree-v1"], {
  revalidate: 3600,
  tags: ["library-tree"],
});

/** مرحلة الطالب وصفّه، من صفّه في الموقع. بترجع null لو الحساب مش طالب أو من غير صف. */
export async function stageForGrade(
  gradeId: string | null
): Promise<{ stage: string; grade: string } | null> {
  if (!gradeId) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("education_grades")
    .select("name, stage_id, education_stages(name)")
    .eq("id", gradeId)
    .abortSignal(AbortSignal.timeout(5000))
    .maybeSingle();
  if (!data) return null;
  const stage = (data as { education_stages?: { name?: string } | { name?: string }[] }).education_stages;
  const name = Array.isArray(stage) ? stage[0]?.name : stage?.name;
  if (!name) return null;
  return { stage: name, grade: (data as { name?: string }).name ?? "" };
}
