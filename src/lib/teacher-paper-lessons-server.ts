import { canonicalSubject } from "@/config/subjects";
import { contentLanguageOf } from "@/lib/student-track";
import {
  hiddenSourceBooks,
  inList,
  regularStudentSourceFilter,
  studentSourceGate,
} from "@/lib/source-books";
import { gradeScopeOrFilters } from "@/lib/question-grade-core";
import {
  filterVerifiedForGenerator,
  type GeneratorRow,
  type GeneratorScope,
} from "@/lib/exam-generator-core";
import {
  buildPaperLessons,
  type PaperLesson,
} from "@/lib/teacher-paper-lessons-core";
import type { createAdminClient } from "@/lib/supabase/server";

type Admin = ReturnType<typeof createAdminClient>;

export interface TeacherPaperScopeInput {
  grade?: number | null;
  system?: "general" | "baccalaureate" | null;
  track?: string | null;
}

/** مادة المدرس من صفّه هو فقط — لا اختيار من الواجهة. */
export async function resolveTeacherPaperScope(
  admin: Admin,
  teacherId: string,
  input: TeacherPaperScopeInput
): Promise<GeneratorScope | null> {
  const { data } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", teacherId)
    .maybeSingle();
  const subject = canonicalSubject(String(data?.subject ?? ""));
  if (!subject) return null;
  return {
    subject,
    language: contentLanguageOf(subject),
    grade: input.grade ?? 3,
    system: input.system ?? "general",
    track: input.track?.trim() ? input.track.trim() : null,
    lessonKey: null,
    sourceBook: null,
    selectionTopics: [],
    selectionLessonKeys: [],
  };
}

const LESSON_COLUMNS =
  "id, subject, grade, system, track, source_book, key_multi, lesson_key, topic, format, options, correct_index, accepted_indices, model_answer, explanation, answer_status, language, needs_figure, figures, figure_quarantined, row_state, preferred";

/**
 * جزئيات نظيفة بعدّادات حقيقية: نفس شروط بركة الورقة وبوابة التحقق،
 * فالعدد جنب كل جزئية هو اللي الورقة تقدر تبني منه فعلًا، وبلا أي
 * اسم مصدر أو نموذج في القائمة.
 */
export async function fetchTeacherPaperLessons(
  admin: Admin,
  scope: GeneratorScope
): Promise<PaperLesson[]> {
  const hidden = await hiddenSourceBooks(admin);
  const gate = await studentSourceGate(admin);
  const rows: GeneratorRow[] = [];
  const PAGE = 1000;
  const MAX = 20000;
  for (let from = 0; from < MAX; from += PAGE) {
    let query = admin
      .from("question_bank")
      .select(LESSON_COLUMNS)
      .eq("subject", scope.subject)
      .in("answer_status", ["official", "derived", "published_third_party"])
      .or("model_answer.not.is.null,parts.not.is.null")
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      .eq("figure_quarantined", false)
      .not("key_multi", "is", true)
      .or("row_state.is.null,row_state.neq.rejected")
      .or("preferred.is.null,preferred.eq.true")
      .or(
        hidden.length > 0
          ? `source_book.is.null,source_book.not.in.${inList(hidden)}`
          : "source_book.not.is.null,source_book.is.null"
      )
      .eq("language", scope.language)
      .or(regularStudentSourceFilter(gate))
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    for (const filter of gradeScopeOrFilters(scope)) query = query.or(filter);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as unknown as GeneratorRow[];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  const { verified } = filterVerifiedForGenerator(rows, scope, gate);
  return buildPaperLessons(verified);
}
