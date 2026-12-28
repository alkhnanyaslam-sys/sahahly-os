import {
  isKnownCurriculumSubject,
  normalizeSubjectName,
  personalizationFromOptions,
  subjectInPersonalization,
  tracksOfGrade,
} from "../../src/lib/student-personalization-core";
import type { SignupOptions } from "../../src/lib/signup-options";
import fallback from "../../src/lib/signup-options-fallback.json";

let failures = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "ok" : "FAIL"} ${name}`);
  if (!ok) failures++;
}

const options = fallback as unknown as SignupOptions;
const grade3 = options.grades.find((g) => g.name === "الصف الثالث الثانوي")!;
const grade1 = options.grades.find((g) => g.name === "الصف الأول الثانوي")!;
const science = options.tracks.find(
  (t) => t.grade_id === grade3.id && t.name === "علمي علوم"
)!;
const mathTrack = options.tracks.find(
  (t) => t.grade_id === grade3.id && t.name === "علمي رياضة"
)!;

// علمي علوم: مواد الشعبة بس، والرياضيات بره رغم صف legacy null.
const sci = personalizationFromOptions(options, grade3.id, science.id);
check("science complete", sci.complete);
check("science has biology", subjectInPersonalization(sci, "الأحياء"));
check("science has physics", subjectInPersonalization(sci, "الفيزياء"));
check("science NO math", !subjectInPersonalization(sci, "الرياضيات"));
check("science NO math bare", !subjectInPersonalization(sci, "رياضيات"));
check("science NO history", !subjectInPersonalization(sci, "التاريخ"));
// بلا لغة ثانية مختارة: ولا مادة لغة ثانية بتظهر لحد ما يختار.
check("science needs second language", sci.needsSecondLanguage);
check("science NO french before choice", !subjectInPersonalization(sci, "اللغة الفرنسية"));
check("science NO generic before choice", !subjectInPersonalization(sci, "اللغة الأجنبية الثانية"));
check("science subject count 9 before choice", sci.subjects.length === 9);

// ألماني: الألمانية بس، لا فرنساوي ولا العامة.
const sciDe = personalizationFromOptions(options, grade3.id, science.id, "de");
check("german chosen", sciDe.secondLanguage === "de" && !sciDe.needsSecondLanguage);
check("german has german", subjectInPersonalization(sciDe, "اللغة الألمانية"));
check("german NO french", !subjectInPersonalization(sciDe, "اللغة الفرنسية"));
check("german NO italian", !subjectInPersonalization(sciDe, "اللغة الإيطالية"));
check("german NO generic", !subjectInPersonalization(sciDe, "اللغة الأجنبية الثانية"));
check("german subject count 10", sciDe.subjects.length === 10);

// فرنساوي للمقارنة: الفرنسية بس.
const sciFr = personalizationFromOptions(options, grade3.id, science.id, "fr");
check("french has french", subjectInPersonalization(sciFr, "اللغة الفرنسية"));
check("french NO german", !subjectInPersonalization(sciFr, "اللغة الألمانية"));

// أولى ثانوي: الخريطة فيها العامة بس، فبتتبدل بلغة الطالب المختارة.
const firstDe = personalizationFromOptions(options, grade1.id, null, "de");
check("grade1 german replaces generic", subjectInPersonalization(firstDe, "اللغة الألمانية"));
check("grade1 NO generic after choice", !subjectInPersonalization(firstDe, "اللغة الأجنبية الثانية"));
check("grade1 NO french", !subjectInPersonalization(firstDe, "اللغة الفرنسية"));

// علمي رياضة: الرياضيات موجودة، الأحياء بره.
const math = personalizationFromOptions(options, grade3.id, mathTrack.id);
check("math track has math", subjectInPersonalization(math, "الرياضيات"));
check("math track NO biology", !subjectInPersonalization(math, "الأحياء"));

// صف بلا شعب: مواد الصف (null) من غير شعبة.
const first = personalizationFromOptions(options, grade1.id, null);
check("grade1 complete without track", first.complete);
check("grade1 has math", subjectInPersonalization(first, "الرياضيات"));
check("grade1 subjects 10 before choice", first.subjects.length === 10);

// ملف ناقص: صف له شعب بلا شعبة، أو بلا صف أصلًا.
const noTrack = personalizationFromOptions(options, grade3.id, null);
check("grade3 no track incomplete", !noTrack.complete);
check("incomplete sees nothing", !subjectInPersonalization(noTrack, "الأحياء"));
const noGrade = personalizationFromOptions(options, null, null);
check("no grade incomplete", !noGrade.complete);

// شعبة بلا صف في الملف: صف الشعبة بيكمل الملف.
const trackOnly = personalizationFromOptions(options, null, science.id);
check("track implies grade", trackOnly.complete && trackOnly.gradeId === grade3.id);

// شعبة من صف تاني: متناقضة، ما تتحسبش.
const mismatch = personalizationFromOptions(options, grade1.id, science.id);
check("mismatched track ignored", mismatch.trackId === null);

// تطبيع ومادة معروفة.
check("normalize strips al", normalizeSubjectName("الفيزياء") === normalizeSubjectName("فيزياء"));
check("known subject math", isKnownCurriculumSubject(options, "رياضيات"));
check("custom label unknown", !isKnownCurriculumSubject(options, "كورس برمجة خارجي"));

// شعب الصف فقط.
const grade3Tracks = tracksOfGrade(options, grade3.id);
check(
  "tracks of grade3 only",
  grade3Tracks.length > 0 && grade3Tracks.every((t) => t.grade_id === grade3.id)
);
check("tracks of grade1 empty", tracksOfGrade(options, grade1.id).length === 0);

if (failures > 0) process.exit(1);
console.log("personalization cases passed");
