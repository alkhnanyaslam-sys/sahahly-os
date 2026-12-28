import type { SignupOptions } from "@/lib/signup-options";
import {
  gradeScopeFromNames,
  type StudentGradeScope,
} from "@/lib/question-grade-core";
import {
  GENERIC_SECOND_LANGUAGE_SUBJECT,
  isSecondLanguageCode,
  isSecondLanguageSubjectName,
  secondLanguageSubjectName,
  type SecondLanguageCode,
} from "@/lib/second-language-core";

/**
 * نواة تخصيص المحتوى للطالب — منطق نقي بلا قاعدة بيانات.
 *
 * القاعدة الواحدة اللي كل الأسطح بتسألها (بنك، وزارة، جولة امتحان، دروس،
 * خطط، مكتبة، كويز): الطالب يشوف مواد صفه وشعبته بس، من خريطة المنهج
 * الفعلية (`subject_grades`)، مش من قائمة مكتوبة في كل صفحة.
 *
 * قرارات آمنة موثقة (قرارات مالك معلقة، 22 ديسمبر 2026):
 * - صف له شعب والطالب اختار شعبة: مواد (الصف + الشعبة) فقط. صفوف
 *   legacy بـ`track_id=null` في صفوف لها شعب **لا** تُعامل كمشتركة،
 *   لأنها تشمل الرياضيات في 3ث وتفعيلها يعيد الرياضيات لعلمي علوم.
 * - صف بلا شعب أصلًا (1ث، إعدادي، ابتدائي): مواد (الصف + null).
 * - صف له شعب والطالب بلا شعبة، أو بلا صف أصلًا: ملف ناقص،
 *   والتوجيه لاستكماله بدل عرض كل المواد.
 * - لا اختراع علاقات: خريطة رياضيات/إحصاء علمي رياضة كما هي في
 *   البيانات لحد قرار المالك.
 */

export interface PersonalSubject {
  id: string;
  name: string;
  language: string;
}

export interface Personalization {
  /** ملف مكتمل: صف معروف، وشعبة معروفة لو الصف له شعب. */
  complete: boolean;
  gradeId: string | null;
  gradeName: string | null;
  gradeHasTracks: boolean;
  /** رقم الصف الثانوي 1/2/3 لبُعد بنك الأسئلة (هجرة 062)، أو null. */
  gradeNumber: number | null;
  /** نطاق صف/نظام/شعبة الطالب لفلترة بركة البنك وعدّاداتها. */
  gradeScope: StudentGradeScope;
  trackId: string | null;
  trackName: string | null;
  /** لغة الطالب الثانية المختارة (fr/de/it/es/zh) أو null لو لسه ما اختارش. */
  secondLanguage: SecondLanguageCode | null;
  /** ملف مكتمل الصف/الشعبة ولسه بلا لغة ثانية: يُطلب منه الاختيار عند الدخول. */
  needsSecondLanguage: boolean;
  /** مواد الطالب من خريطة المنهج، بترتيب المواد المرجعي. */
  subjects: PersonalSubject[];
  /** أسماء المواد المسموحة كما هي في جدول subjects. */
  subjectNames: Set<string>;
  /** نفس الأسماء مطبّعة للمطابقة المتسامحة (ال/همزات/ة/ى). */
  normalizedNames: Set<string>;
}

/** تطبيع اسم مادة للمطابقة: «الفيزياء» و«فيزياء» و«الفيزياء » واحد. */
export function normalizeSubjectName(name: string): string {
  return name
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[اإآ]ل/, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
}

export function personalizationFromOptions(
  options: SignupOptions,
  gradeId: string | null,
  trackId: string | null,
  secondLanguage?: string | null
): Personalization {
  const track = trackId
    ? options.tracks.find((item) => item.id === trackId) ?? null
    : null;
  // الشعبة بتحمل صفها: لو الملف فيه شعبة بلا صف (بيانات قديمة)،
  // صف الشعبة هو الصف، مش ملف ناقص.
  const effectiveGradeId = gradeId ?? track?.grade_id ?? null;
  const grade = effectiveGradeId
    ? options.grades.find((item) => item.id === effectiveGradeId) ?? null
    : null;
  const gradeHasTracks = grade
    ? grade.has_tracks ||
      options.tracks.some((item) => item.grade_id === grade.id)
    : false;
  // شعبة من صف تاني غير صف الملف: بيانات متناقضة، الشعبة ما تتحسبش.
  const effectiveTrack =
    track && grade && track.grade_id === grade.id ? track : null;

  const complete = Boolean(
    grade && (!gradeHasTracks || effectiveTrack)
  );

  let allowedIds = new Set<string>();
  if (grade && complete) {
    allowedIds = new Set(
      options.subject_grades
        .filter((row) =>
          gradeHasTracks
            ? row.grade_id === grade.id &&
              row.track_id === effectiveTrack?.id
            : row.grade_id === grade.id && row.track_id === null
        )
        .map((row) => row.subject_id)
    );
  }

  const chosenSecondLanguage = isSecondLanguageCode(secondLanguage)
    ? secondLanguage
    : null;
  const chosenSubjectName = secondLanguageSubjectName(chosenSecondLanguage);

  let subjects = options.subjects
    .filter((subject) => allowedIds.has(subject.id))
    .map((subject) => ({
      id: subject.id,
      name: subject.name,
      language: subject.language,
    }));

  // فلترة اللغة الثانية في طبقة المواد: الطالب يشوف لغته هو بس.
  // بلا اختيار (حالي لسه ما اختارش) ما بتظهرش أي مادة لغة ثانية لحد
  // ما يختار عند الدخول — جلسته وحسابه زي ما هما، والطلب بيوصله.
  if (complete) {
    const hasChosen = subjects.some((s) => s.name === chosenSubjectName);
    const hasGeneric = subjects.some(
      (s) => s.name === GENERIC_SECOND_LANGUAGE_SUBJECT
    );
    subjects = subjects.filter((subject) => {
      if (!isSecondLanguageSubjectName(subject.name)) return true;
      if (!chosenSubjectName) return false;
      if (subject.name === chosenSubjectName) return true;
      // العامة مكانها اللغة المختارة نفسها: بتختفي لو المختارة موجودة
      // باسمها (3ث)، وبتتبدل بيها تحت لو الخريطة فيها العامة بس (1ث/2ث).
      return false;
    });
    if (chosenSubjectName && !hasChosen && hasGeneric) {
      const chosen = options.subjects.find((s) => s.name === chosenSubjectName);
      if (chosen) {
        subjects = [
          ...subjects,
          { id: chosen.id, name: chosen.name, language: chosen.language },
        ];
      }
    }
  }

  const stage = grade
    ? options.stages.find((item) => item.id === grade.stage_id) ?? null
    : null;
  const system = stage
    ? options.systems.find((item) => item.id === stage.system_id) ?? null
    : null;
  const gradeScope = gradeScopeFromNames({
    gradeName: grade?.name ?? null,
    stageName: stage?.name ?? null,
    systemName: system?.name ?? null,
    trackName: effectiveTrack?.name ?? null,
  });

  return {
    complete,
    gradeId: grade?.id ?? null,
    gradeName: grade?.name ?? null,
    gradeHasTracks,
    gradeNumber: gradeScope.grade,
    gradeScope,
    trackId: effectiveTrack?.id ?? null,
    trackName: effectiveTrack?.name ?? null,
    secondLanguage: chosenSecondLanguage,
    needsSecondLanguage: complete && !chosenSecondLanguage,
    subjects,
    subjectNames: new Set(subjects.map((subject) => subject.name)),
    normalizedNames: new Set(
      subjects.map((subject) => normalizeSubjectName(subject.name))
    ),
  };
}

/** هل المادة دي من مواد الطالب؟ مطابقة متسامحة بالتطبيع. */
export function subjectInPersonalization(
  personalization: Personalization,
  subjectName: string
): boolean {
  if (!personalization.complete) return false;
  if (personalization.subjectNames.has(subjectName.trim())) return true;
  return personalization.normalizedNames.has(
    normalizeSubjectName(subjectName)
  );
}

/**
 * هل الاسم ده مادة منهج معروفة أصلًا (في أي صف/شعبة)؟
 * بيفرّق بين «مادة منهج مش من مسارك» و«عنوان حر» في الدروس الخارجية.
 */
export function isKnownCurriculumSubject(
  options: SignupOptions,
  subjectName: string
): boolean {
  const normalized = normalizeSubjectName(subjectName);
  return options.subjects.some(
    (subject) => normalizeSubjectName(subject.name) === normalized
  );
}

/** شعب صف بعينه، لصفحة اختيار الشعبة. */
export function tracksOfGrade(
  options: SignupOptions,
  gradeId: string | null
): { id: string; name: string; grade_id: string }[] {
  if (!gradeId) return [];
  return options.tracks.filter((track) => track.grade_id === gradeId);
}
