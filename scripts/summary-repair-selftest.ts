/**
 * فحص إصلاح ملخص موضوع فقط: نقص المصطلحات بيتلقط، إعادة واحدة
 * ببرومبت إصلاحي صريح، ومصدر المستخدم ما بيتعادش.
 * تشغيل: npm run check:summary-repair
 */
import {
  shouldRepairSummary,
  summaryCompletenessIssues,
  summaryMinimums,
  summaryRepairInstruction,
  SUMMARY_REJECTED_MESSAGE,
} from "../src/lib/summary-repair-core";

let failures = 0;
function check(label: string, ok: boolean) {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failures += 1;
}

const incomplete = summaryCompletenessIssues(
  { keyPoints: 8, sections: 4, definitions: 1, teachingPlan: 0, markingNotes: 0 },
  "detailed",
  false
);
check(
  "مصطلحات أقل من الحد بتتلقط كنقص صريح",
  incomplete.length === 1 && incomplete[0].includes("definitions") && incomplete[0].includes("3")
);
check(
  "ملخص مكتمل بلا نواقص",
  summaryCompletenessIssues(
    { keyPoints: 8, sections: 4, definitions: 3, teachingPlan: 0, markingNotes: 0 },
    "detailed",
    false
  ).length === 0
);
check(
  "مصدر مستخدم قصير بيخفف المصطلحات والأقسام",
  summaryCompletenessIssues(
    { keyPoints: 4, sections: 1, definitions: 0, teachingPlan: 0, markingNotes: 0 },
    "detailed",
    true
  ).length === 0 && summaryMinimums("advanced", false).definitions === 3
);
check(
  "إعادة واحدة لموضوع فقط/بنك بس",
  shouldRepairSummary({ sourceKind: "none", attempt: 0 }) &&
    shouldRepairSummary({ sourceKind: "bank", attempt: 0 }) &&
    !shouldRepairSummary({ sourceKind: "none", attempt: 1 }) &&
    !shouldRepairSummary({ sourceKind: "file", attempt: 0 }) &&
    !shouldRepairSummary({ sourceKind: "text", attempt: 0 })
);
const repair = summaryRepairInstruction(incomplete, "detailed", false);
check(
  "برومبت الإصلاح بيقول النقص والحد الأدنى ومنع التكرار",
  repair.includes("محاولة إصلاح واحدة") &&
    repair.includes("definitions") &&
    repair.includes("على الأقل 3") &&
    repair.includes("مختلفة فعلًا")
);
check(
  "رسالة الفشل بتقول الحصة رجعت",
  SUMMARY_REJECTED_MESSAGE.includes("ما اتخصمش من رصيدك")
);

if (failures > 0) {
  console.error(`summary-repair selftest: ${failures} failure(s)`);
  process.exit(1);
}
console.log("summary-repair selftest: PASS");
