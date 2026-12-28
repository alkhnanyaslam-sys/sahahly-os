/**
 * بُعد الصف/النظام/الشعبة لبنك الأسئلة — منطق نقي بلا قاعدة بيانات
 * (هجرة 062، 28 ديسمبر 2026).
 *
 * المشكلة: `question_bank` كان بلا عمود صف، وكل سحب بمفتاح اسم المادة
 * بس. تحميل أسئلة أولى/تانية ثانوي كان هيخلطها في بركة تالتة لنفس
 * المواد (فيزياء أولى في اختبار تالتة والعكس).
 *
 * القاعدة الواحدة اللي كل مسارات الطالب بتسألها (كويز، بنك، فصول،
 * عدّادات، شات بوت، وزارة، جولة امتحان):
 * - `grade` على الصف = رقم الصف الثانوي (1/2/3). الصفوف القديمة كلها
 *   `grade=null` وهي تالتة تاريخيًا، فالـnull بيُعامل كتالتة فقط —
 *   لا backfill جماعي على 144 ألف صف، والفهرس بيشتغل على null عادي.
 *   أي تحميل جديد لأولى/تانية لازم يختم `grade` صراحة، وإلا الصف
 *   هيظهر لتالتة بس (فشل آمن في اتجاه عدم الخلط، مش فتح).
 * - `system` على الصف: 'general' (التعليم العام) أو 'baccalaureate'
 *   (البكالوريا المصرية). null = مشترك بين النظامين.
 * - `track` على الصف: اسم الشعبة كما في `education_tracks`
 *   («علمي علوم» مثلًا). null = مشترك بين الشعب.
 * - طالب صفه مش معروف/مش ثانوي: fail-closed، مفيش صفوف — بدل ما
 *   ياخد أسئلة تالتة بالغلط زي قبل الهجرة.
 */

export interface StudentGradeScope {
  /** رقم الصف الثانوي 1/2/3، أو null لو مش معروف/مش ثانوي. */
  grade: number | null;
  /** 'general' | 'baccalaureate' | null (مش معروف). */
  system: string | null;
  /** اسم شعبة الطالب كما في education_tracks، أو null (صف بلا شعب). */
  track: string | null;
}

export interface BankRowGrade {
  grade?: number | null;
  system?: string | null;
  track?: string | null;
}

/** الصف اللي الـgrade=null القديم بينتمي له تاريخيًا. */
export const LEGACY_NULL_GRADE = 3;

const GRADE_WORDS: Record<string, number> = {
  "الأول": 1,
  "الاول": 1,
  "الثاني": 2,
  "الثالث": 3,
  "الرابع": 4,
  "الخامس": 5,
  "السادس": 6,
};

/**
 * رقم الصف الثانوي من اسم الصف والمرحلة. اسم الصف وحده ملتبس
 * («الصف الأول» ابتدائي و«الصف الأول الثانوي» ثانوي)، فالمرحلة
 * لازم تكون ثانوية صراحة وإلا null (fail-closed).
 */
export function gradeNumberFromNames(
  gradeName: string | null | undefined,
  stageName: string | null | undefined
): number | null {
  const grade = (gradeName ?? "").trim();
  const stage = (stageName ?? "").trim();
  if (!grade) return null;
  const secondary = stage.includes("ثانوي") || grade.includes("الثانوي");
  if (!secondary) return null;
  for (const [word, num] of Object.entries(GRADE_WORDS)) {
    if (grade.includes(word)) return num;
  }
  const digit = grade.match(/[1-6١-٦]/);
  if (digit) {
    const western = "123456".indexOf(digit[0]);
    if (western >= 0) return western + 1;
    const arabic = "١٢٣٤٥٦".indexOf(digit[0]);
    if (arabic >= 0) return arabic + 1;
  }
  return null;
}

/** كود النظام المخزّن على صفوف البنك من اسم النظام في education_systems. */
export function systemCodeFromName(
  systemName: string | null | undefined
): string | null {
  const name = (systemName ?? "").trim();
  if (!name) return null;
  if (name.includes("بكالوريا")) return "baccalaureate";
  if (name.includes("عام")) return "general";
  return name;
}

/** نطاق الطالب من أسماء ملفه (صف/مرحلة/نظام/شعبة). */
export function gradeScopeFromNames(input: {
  gradeName?: string | null;
  stageName?: string | null;
  systemName?: string | null;
  trackName?: string | null;
}): StudentGradeScope {
  return {
    grade: gradeNumberFromNames(input.gradeName, input.stageName),
    system: systemCodeFromName(input.systemName),
    track: input.trackName?.trim() ? input.trackName.trim() : null,
  };
}

/**
 * هل الصف ده من منهج الطالب؟ نفس الحكم في الاستعلام (فلاتر تحت)
 * وإعادة الفحص على الصف الراجع، زي بوابة المصدر بالحرف.
 */
export function rowVisibleToScope(
  row: BankRowGrade,
  scope: StudentGradeScope
): boolean {
  if (scope.grade === null) return false;
  const rowGrade = row.grade ?? LEGACY_NULL_GRADE;
  if (rowGrade !== scope.grade) return false;
  if (row.system && row.system !== scope.system) return false;
  if (row.track && row.track !== scope.track) return false;
  return true;
}

function quoted(value: string): string {
  return `"${value.replace(/"/g, '\\"')}"`;
}

/**
 * شروط `.or(...)` جاهزة للاستعلام، كل شرط بيتحط لوحده (PostgREST
 * بيجمع الشروط العليا بـAND). بلا صف معروف الشرط مستحيل التحقق
 * (`grade.eq.-1`) بدل غياب الشرط اللي كان بيفتح البنك كله.
 */
export function gradeScopeOrFilters(scope: StudentGradeScope): string[] {
  if (scope.grade === null) return ["grade.eq.-1"];
  const filters: string[] = [
    scope.grade === LEGACY_NULL_GRADE
      ? `grade.eq.${LEGACY_NULL_GRADE},grade.is.null`
      : `grade.eq.${scope.grade}`,
  ];
  filters.push(
    scope.system
      ? `system.is.null,system.eq.${quoted(scope.system)}`
      : "system.is.null"
  );
  filters.push(
    scope.track
      ? `track.is.null,track.eq.${quoted(scope.track)}`
      : "track.is.null"
  );
  return filters;
}

/** مفتاح كاش ثابت لنطاق الطالب (تصفح البنك المخزّن في الذاكرة). */
export function gradeScopeKey(scope: StudentGradeScope): string {
  return `${scope.grade ?? ""}\u0000${scope.system ?? ""}\u0000${scope.track ?? ""}`;
}
