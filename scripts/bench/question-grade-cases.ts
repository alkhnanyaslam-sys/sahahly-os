/**
 * حالات بُعد الصف/النظام/الشعبة لبنك الأسئلة (هجرة 062).
 * القاعدة: أولى لا ترى تالتة، تالتة لا ترى أولى/تانية، والصف القديم
 * grade=null لتالتة فقط، والنظام/الشعبة المخزّنين على الصف بيحجبوا
 * غير أصحابهم، والصف المشترك (null) بيعدّي.
 */
import {
  gradeNumberFromNames,
  gradeScopeFromNames,
  gradeScopeOrFilters,
  rowVisibleToScope,
  systemCodeFromName,
} from "../../src/lib/question-grade-core";
import { personalizationFromOptions } from "../../src/lib/student-personalization-core";
import type { SignupOptions } from "../../src/lib/signup-options";
import fallback from "../../src/lib/signup-options-fallback.json";

let failures = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "ok" : "FAIL"} ${name}`);
  if (!ok) failures++;
}

const g1 = gradeScopeFromNames({
  gradeName: "الصف الأول الثانوي",
  stageName: "الثانوية",
  systemName: "التعليم العام",
  trackName: null,
});
const g2sci = gradeScopeFromNames({
  gradeName: "الصف الثاني الثانوي",
  stageName: "الثانوية",
  systemName: "التعليم العام",
  trackName: "علمي",
});
const g3sci = gradeScopeFromNames({
  gradeName: "الصف الثالث الثانوي",
  stageName: "الثانوية",
  systemName: "التعليم العام",
  trackName: "علمي علوم",
});
const g3bac = gradeScopeFromNames({
  gradeName: "الصف الثالث الثانوي",
  stageName: "الثانوية",
  systemName: "البكالوريا المصرية",
  trackName: "الطب وعلوم الحياة",
});

// استخراج الرقم/النظام من الأسماء الفعلية في القاعدة.
check("grade1 number", g1.grade === 1);
check("grade2 number", g2sci.grade === 2);
check("grade3 number", g3sci.grade === 3);
check("general code", g1.system === "general");
check("baccalaureate code", g3bac.system === "baccalaureate");
check("system unknown null", systemCodeFromName(null) === null);
// اسم صف ابتدائي/إعدادي مش ثانوي: مفيش رقم، فمفيش بركة (fail-closed).
check(
  "primary grade no number",
  gradeNumberFromNames("الصف الأول", "الابتدائية") === null
);
check(
  "prep grade no number",
  gradeNumberFromNames("الصف الثالث الإعدادي", "الإعدادية") === null
);

// قلب المهمة: لا خلط بين الصفوف.
check("g1 sees g1 row", rowVisibleToScope({ grade: 1 }, g1));
check("g1 NO g3 row", !rowVisibleToScope({ grade: 3 }, g1));
check("g1 NO legacy null row", !rowVisibleToScope({ grade: null }, g1));
check("g2 NO legacy null row", !rowVisibleToScope({ grade: null }, g2sci));
check("g3 sees legacy null row", rowVisibleToScope({ grade: null }, g3sci));
check("g3 sees g3 row", rowVisibleToScope({ grade: 3 }, g3sci));
check("g3 NO g1 row", !rowVisibleToScope({ grade: 1 }, g3sci));
check("g3 NO g2 row", !rowVisibleToScope({ grade: 2 }, g3sci));
check("g2 sees g2 row", rowVisibleToScope({ grade: 2 }, g2sci));

// النظام: المخزّن بيحجب غير صاحبه، والمشترك بيعدّي للاتنين.
check(
  "general row hidden from baccalaureate",
  !rowVisibleToScope({ grade: 3, system: "general" }, g3bac)
);
check(
  "baccalaureate row hidden from general",
  !rowVisibleToScope({ grade: 3, system: "baccalaureate" }, g3sci)
);
check(
  "shared system row visible to both",
  rowVisibleToScope({ grade: 3, system: null }, g3sci) &&
    rowVisibleToScope({ grade: 3, system: null }, g3bac)
);

// الشعبة: نفس القاعدة.
check(
  "track row hidden from other track",
  !rowVisibleToScope({ grade: 3, track: "علمي رياضة" }, g3sci)
);
check(
  "track row visible to own track",
  rowVisibleToScope({ grade: 3, track: "علمي علوم" }, g3sci)
);
check(
  "track-stamped row hidden from trackless grade1",
  !rowVisibleToScope({ grade: 1, track: "علمي" }, g1)
);

// صف مش معروف: لا شيء، وفلاتر الاستعلام مستحيلة التحقق مش غايبة.
const unknown = gradeScopeFromNames({ gradeName: null, stageName: null });
check("unknown grade sees nothing", !rowVisibleToScope({ grade: null }, unknown));
check(
  "unknown grade filter impossible",
  gradeScopeOrFilters(unknown).join("|") === "grade.eq.-1"
);
check(
  "g3 filter includes legacy null",
  gradeScopeOrFilters(g3sci)[0] === "grade.eq.3,grade.is.null"
);
check("g1 filter exact", gradeScopeOrFilters(g1)[0] === "grade.eq.1");
check(
  "track filter quoted",
  gradeScopeOrFilters(g3sci).some((f) => f.includes('track.eq."علمي علوم"'))
);

// التخصيص الموحد بيحمل النطاق جاهز من خريطة التسجيل الفعلية.
const options = fallback as unknown as SignupOptions;
const grade3 = options.grades.find((g) => g.name === "الصف الثالث الثانوي")!;
const science = options.tracks.find(
  (t) => t.grade_id === grade3.id && t.name === "علمي علوم"
)!;
const sci = personalizationFromOptions(options, grade3.id, science.id);
check("personalization grade number", sci.gradeNumber === 3);
check("personalization scope grade", sci.gradeScope.grade === 3);
check("personalization scope track", sci.gradeScope.track === "علمي علوم");
const grade1 = options.grades.find((g) => g.name === "الصف الأول الثانوي")!;
const first = personalizationFromOptions(options, grade1.id, null);
check("personalization g1 number", first.gradeNumber === 1);
check(
  "personalization g1 cannot see legacy",
  !rowVisibleToScope({ grade: null }, first.gradeScope)
);

if (failures > 0) {
  console.log(`FAIL ${failures} question-grade cases`);
  process.exit(1);
}
console.log("ok all question-grade cases");
