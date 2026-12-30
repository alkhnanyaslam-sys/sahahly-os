import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const publish = read("src/app/api/assessments/[id]/publish/route.ts");
const questions = read("src/app/api/assessments/[id]/questions/route.ts");
const manager = read("src/components/dashboard/AssessmentsManager.tsx");
const editor = read("src/components/dashboard/QuestionsEditor.tsx");
const homework = read("src/app/student/homework/page.tsx");
const studentApi = read("src/app/api/student/assessments/[id]/route.ts");

const checks = [
  ["publish rejects zero questions", publish.includes("questionCount === 0") && publish.includes("لسه مسودة")],
  ["publish rejects incomplete expected count", publish.includes("questionCount !== assessment.expected_question_count")],
  ["publish is atomic/idempotent", publish.includes('.is("published_at", null)') && publish.includes("already_published")],
  ["publish sends group notification", publish.includes('kind: "assessment_published"') && publish.includes("dedupe_key")],
  ["saving questions does not auto-publish", !questions.includes("assessment_published") && questions.includes('status: assessment.published_at ? "published" : "draft"')],
  ["create redirects teacher to questions", manager.includes("/questions`)") && manager.includes("احفظ المسودة وكمل الأسئلة")],
  ["manager shows draft state", manager.includes("مسودة: لسه ما اتنشرش للطلاب")],
  ["editor has explicit publish button", editor.includes("انشر للطلاب") && editor.includes("/publish")],
  ["student list hides drafts", homework.includes('.not("published_at", "is", null)')],
  ["student API hides drafts", (studentApi.match(/!assessment\.published_at/g) ?? []).length >= 3],
];

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "✓" : "✗"} ${name}`);
  if (!ok) failed += 1;
}
if (failed) process.exit(1);
console.log(`assessment publish selftest: ${checks.length}/${checks.length}`);
