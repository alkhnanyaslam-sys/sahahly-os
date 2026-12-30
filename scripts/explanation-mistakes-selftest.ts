/**
 * اختبار ذاتي لمعالجة التفسير + «أخطائي» الموحّدة (تدقيق ٣٠ ديسمبر).
 * بيغطي: فارغ/قصير/عام/حرف مخالف، dedupe داخل الدفعة، وفحص تسريب
 * ثابت: مفيش correct/explanation/model قبل الإجابة/التسليم/الاعتماد
 * في أي سطح طالب.
 */
import { readFileSync } from "node:fs";
import {
  buildExplanation,
  declaredAnswerIndex,
  explanationLetterMismatch,
  isAdequateExplanation,
} from "../src/lib/explanation-core";
import { mistakeQuestionHash, prepareMistakes } from "../src/lib/student-mistakes";
import { parseCsvQuestions, parsePastedQuestions } from "../src/lib/quiz-import";
import { buildOwnerQuizRows } from "../src/lib/owner-quiz-core";
import { buildAssessmentReview } from "../src/lib/assessment-review";

let failures = 0;
function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    console.log(`ok - ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL - ${name} ${detail}`);
  }
}

const options = ["القاهرة", "الجيزة", "الإسكندرية", "الأقصر"];

// 1. فارغ: بديل غير فارغ بيذكر الصح والموضوع واختيار الطالب الغلط.
const empty = buildExplanation({
  explanation: "",
  options,
  correctIndex: 0,
  chosenIndex: 1,
  topic: "عواصم مصر",
  subject: "الدراسات",
});
check("empty explanation gets fallback", empty.quality === "fallback" && empty.text.includes("القاهرة") && empty.text.includes("الجيزة") && empty.text.includes("عواصم مصر"), empty.text);

// 2. قصير: النص الأصلي يفضل ويتزود عليه الربط بالصح.
const short = buildExplanation({ explanation: "ترجمة دقيقة.", options, correctIndex: 2, chosenIndex: 0, topic: "الترجمة" });
check("short/generic augmented, original kept", short.quality === "augmented" && short.text.startsWith("ترجمة دقيقة.") && short.text.includes("الإسكندرية"), short.text);
check("short is not adequate", !isAdequateExplanation("ترجمة دقيقة."));

// 3. كافٍ: يتعرض زي ما هو.
const adequateText = "العاصمة الحالية لمصر هي مدينة القاهرة منذ العصر الفاطمي، وهي مقر الحكم والإدارة.";
const adequate = buildExplanation({ explanation: adequateText, options, correctIndex: 0 });
check("adequate kept verbatim", adequate.quality === "adequate" && adequate.text === adequateText);

// 4. حرف مخالف: النص المخالف ما يتعرضش أبدًا.
check("declared letter parsed", declaredAnswerIndex("الإجابة الصحيحة هي ب لأنها الأقرب.") === 1);
check("mismatch detected", explanationLetterMismatch("الترجمة العربية الأقرب هي ج.", 0));
const mismatch = buildExplanation({
  explanation: "الترجمة العربية الأقرب هي ج، لأن المعنى مطابق تمامًا للنص الأصلي المذكور.",
  options,
  correctIndex: 0,
  chosenIndex: 2,
});
check("mismatch dropped for fallback", mismatch.quality === "dropped_mismatch" && !mismatch.text.includes("هي ج") && mismatch.text.includes("القاهرة"), mismatch.text);
check("matching letter is fine", !explanationLetterMismatch("الإجابة هي أ لأنها العاصمة.", 0));
check("english mismatch detected", explanationLetterMismatch("The correct answer is C because of the rule.", 0));

// 5. مكتوب: نموذج الإجابة هو التفسير.
const written = buildExplanation({ explanation: "", modelAnswer: "خطوات الحل كاملة هنا.", format: "essay" });
check("written uses model answer", written.text.includes("خطوات الحل"));
const writtenEmpty = buildExplanation({ explanation: null, modelAnswer: null, format: "essay" });
check("written empty still non-empty", writtenEmpty.text.length > 10);

// 6. dedupe داخل الدفعة + بصمة قديمة ثابتة + رفض بلا مفتاح.
const prepared = prepareMistakes([
  { subject: "الرياضيات", question: "ما ناتج ٢+٢؟", options: ["٣", "٤"], correctIndex: 1, chosenIndex: 0, explanation: "" },
  { subject: "الرياضيات", question: "ما ناتج ٢+٢؟", options: ["٣", "٤"], correctIndex: 1, chosenIndex: 0, explanation: "جمع عددين صحيحين يعطي الناتج مباشرة دون أي خطوات إضافية معقدة." },
  { subject: "الرياضيات", question: "سؤال بلا مفتاح؟", options: ["أ", "ب"], correctIndex: null },
  { subject: "الرياضيات", question: "   ", options: ["أ", "ب"], correctIndex: 0 },
]);
check("batch deduped to one row", prepared.length === 1, JSON.stringify(prepared));
check("longest explanation wins in dedupe", prepared[0]?.explanation.includes("جمع عددين"));
check("hash matches legacy trim hash", prepared[0]?.question_hash === mistakeQuestionHash("  ما ناتج ٢+٢؟  "));
check("prepared explanation never empty", prepared.every((row) => row.explanation.trim().length > 0));

// اختيار صح خامس (تقييم مدرس لحد ٨ اختيارات) ما يترفضش في التجهيز.
const wide = prepareMistakes([
  { subject: "الكيمياء", question: "سؤال واسع؟", options: ["١", "٢", "٣", "٤", "٥", "٦"], correctIndex: 5, explanation: "" },
]);
check("correct_index 5 prepared (migration 085)", wide.length === 1 && wide[0].correct_index === 5);

// 7. فحص تسريب ثابت على أسطح الطالب.
function source(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const review = source("src/app/api/student/review/route.ts");
check("review GET strips model/scoring for all formats", review.includes("model_answer: null, scoring_points: null") && !review.includes(': row\n  );'));
check("review reveal requires written answer", review.includes("reveal_written") && review.includes("answer_text: z.string().trim().min(1)"));

const assessmentStudent = source("src/app/api/student/assessments/[id]/route.ts");
check("assessment review gated on approved", assessmentStudent.includes('attempt?.status === "approved"') && assessmentStudent.includes("review = null"));
check("assessment essay scores hidden pre-approval", assessmentStudent.includes("essay_scores: approved ? attempt.essay_scores : {}"));
const assessmentGet = assessmentStudent.slice(assessmentStudent.indexOf("export async function GET"), assessmentStudent.indexOf("export async function POST"));
check("assessment GET questions carry no correct/model", !assessmentGet.includes("correct_index,") || assessmentGet.includes("safeQuestions"));

const examStart = source("src/app/api/student/exam-round/route.ts");
const publicQuestions = examStart.slice(examStart.indexOf("const publicQuestions"), examStart.indexOf("const rounds"));
check("exam-round start leaks no key", !/correct_index|explanation|model_answer/.test(publicQuestions));

const ministry = source("src/app/api/student/ministry-practice/route.ts");
const ministryGet = ministry.slice(ministry.indexOf("export async function GET"), ministry.indexOf("export async function POST"));
check("ministry GET leaks no key/explanation", !/correct_index|explanation,|model_answer/.test(ministryGet.split(".select(")[1]?.split(")")[0] ?? ""));

const bank = source("src/app/api/student/bank/route.ts");
const bankGet = bank.slice(bank.indexOf("export async function GET"), bank.indexOf("export async function POST"));
check("bank GET response has no correct/explanation", !bankGet.includes("correct_index: row") && !bankGet.includes("explanation: row"));

const quiz = source("src/app/api/student/quiz/[id]/route.ts");
check("quiz start serves public questions only", quiz.includes("servedQuestions(admin, session.questions as PublicQuestion[])"));
check("quiz self-mark gated on submitted", quiz.includes('session.status !== "submitted" && session.status !== "expired"'));

// كل سطح غلط بيعدي على الكاتب الموحّد.
for (const [name, path] of [
  ["quiz", "src/app/api/student/quiz/[id]/route.ts"],
  ["exam-round", "src/app/api/student/exam-round/[id]/route.ts"],
  ["assessment approve", "src/app/api/assessments/[id]/attempts/route.ts"],
  ["assessment student ensure", "src/app/api/student/assessments/[id]/route.ts"],
  ["ministry", "src/app/api/student/ministry-practice/route.ts"],
  ["bank", "src/app/api/student/bank/route.ts"],
] as const) {
  const text = source(path);
  check(`${name} records mistakes via unified writer`, text.includes("recordStudentMistakes") || text.includes("recordAssessmentMistakes"));
}


// 8. استيراد المدرس: «شرح:» في اللصق وعمود explanation في CSV.
const pasted = parsePastedQuestions(
  "س: ما وحدة التيار؟\nأ) الفولت\nب) الأمبير *\nموديل: الأمبير\nشرح: الأمبير بيقيس معدل مرور الشحنة في الثانية."
);
check("paste import keeps explanation", pasted.errors.length === 0 && (pasted.questions[0]?.explanation ?? "").includes("معدل مرور الشحنة"), JSON.stringify(pasted));
const csv = parseCsvQuestions(
  "question,option1,option2,correct,points,explanation\nما وحدة التيار؟,الفولت,الأمبير,2,1,الأمبير وحدة شدة التيار لأنه معدل الشحنة"
);
check("csv import keeps explanation", csv.errors.length === 0 && csv.questions[0]?.correct_index === 1 && (csv.questions[0]?.explanation ?? "").includes("شدة التيار"), JSON.stringify(csv));
const csvLegacy = parseCsvQuestions("ما وحدة التيار؟,الفولت,الأمبير,2,1");
check("legacy csv still parses", csvLegacy.errors.length === 0 && csvLegacy.questions[0]?.correct_index === 1);

// 8/9. مراجعة التقييم: الشرح المحفوظ يكسب، وإلا شرح البنك المرتبط.
const reviewBuilt = buildAssessmentReview({
  questions: [
    { id: "q1", position: 1, prompt: "س1", options: ["أ", "ب"], correct_index: 1, points: 1, question_type: "mcq", model_answer: "ب", explanation: "شرح المدرس المحفوظ هنا بالتفصيل الكافي للطالب.", bank_question_id: "bank1" },
    { id: "q2", position: 2, prompt: "س2", options: ["أ", "ب"], correct_index: 0, points: 1, question_type: "mcq", model_answer: "أ", explanation: null, bank_question_id: "bank2" },
  ],
  bankById: new Map([
    ["bank1", { explanation: "شرح البنك القديم المفصّل بما يكفي للعرض هنا.", topic: "موضوع", subject: "فيزياء" }],
    ["bank2", { explanation: "شرح البنك المرتبط المفصّل بما يكفي للعرض هنا.", topic: "موضوع", subject: "فيزياء" }],
  ]),
  attempt: { student_id: "s1", answers: { q1: 0, q2: 1 }, essay_answers: {}, essay_scores: {} },
  subject: "فيزياء",
});
check("saved explanation wins over bank", reviewBuilt.review[0].explanation.includes("شرح المدرس"));
check("bank explanation used when none saved", reviewBuilt.review[1].explanation.includes("شرح البنك المرتبط"));
check("assessment mistakes carry explanation", reviewBuilt.mistakes.length === 2 && reviewBuilt.mistakes.every((m) => (m.explanation ?? "").length > 10));

// 11. بناء كويز المالك بيحفظ الرابط ولقطة الشرح/النموذج.
const ownerBuilt = buildOwnerQuizRows(
  ["b1"],
  [{ id: "b1", question: "س؟", options: ["أ", "ب"], correct_index: 1, answer_status: "official", model_answer: "ب", explanation: "شرح كافٍ ومفصّل لسبب صحة الإجابة هنا." }],
  2
);
check("owner quiz row keeps bank link + explanation", ownerBuilt.ok && ownerBuilt.rows[0].bank_question_id === "b1" && (ownerBuilt.rows[0].explanation ?? "").includes("شرح كافٍ"));

// 6-11. فحص ثابت على الأسطح.
const browse = source("src/app/api/teacher/bank/browse/route.ts");
check("teacher browse returns options+correct+explanation", browse.includes("options,") && browse.includes("correct_index: correctIndex") && browse.includes("buildExplanation({"));
check("teacher browse hides source identity", !browse.includes("source_book:") && !browse.includes("source_url") && !browse.includes("check_note"));
check("teacher browse keeps subject lock", browse.includes("resolveLockedTeacherSubject") && browse.includes("subjectLockError"));
const bankBrowser = source("src/components/dashboard/BankBrowser.tsx");
check("teacher browse UI renders green correct + explanation", bankBrowser.includes("row.correct_index") && bankBrowser.includes("row.explanation"));

const paperApi = source("src/app/api/teacher/bank/paper/route.ts");
check("paper API explanation built + variant-safe", paperApi.includes("paperExplanation(row)") && paperApi.includes("paperExplanation(original, variantRow)") && paperApi.includes("variant?.changed"));
const bankPaper = source("src/components/dashboard/BankPaper.tsx");
const questionSheet = bankPaper.slice(bankPaper.indexOf("ورقة الأسئلة: {subject}</h2>"), bankPaper.indexOf("ورقة الإجابة: {subject}"));
check("paper explanation only on answer sheet", !questionSheet.includes("question.explanation") && bankPaper.includes("question.explanation"));

const assessmentQuestions = source("src/app/api/assessments/[id]/questions/route.ts");
check("assessment save keeps bank link + explanation", assessmentQuestions.includes("bank_question_id: bankQuestionId") && assessmentQuestions.includes("bank?.explanation"));
check("assessment bank link verified server-side", assessmentQuestions.includes("row.subject === lockedSubject") && assessmentQuestions.includes("bankById.size !== bankIds.length"));
check("AI explanation kept separate from model", assessmentQuestions.includes("explanation: q.explanation || null") && assessmentQuestions.includes("model_answer: q.model_answer || null"));
const questionsEditor = source("src/components/dashboard/QuestionsEditor.tsx");
check("editor carries bank id/explanation + manual explanation", questionsEditor.includes("bank_question_id: q.id") && questionsEditor.includes("manual.explanation"));

const attemptsUi = source("src/components/dashboard/AttemptsReview.tsx");
check("teacher attempts UI renders explanation", attemptsUi.includes("row.explanation"));

const ownerList = source("src/app/owner/questions/page.tsx");
const ownerTable = source("src/components/owner/QuestionsTable.tsx");
check("owner question list fetches + renders explanation", ownerList.includes("model_answer, explanation") && ownerTable.includes("buildExplanation({") && ownerTable.includes("الشرح"));

const ownerQuizzes = source("src/app/api/owner/quizzes/route.ts");
check("owner quiz preview fetches bank explanation", ownerQuizzes.includes("bankById.get(String(row.bank_question_id))") && ownerQuizzes.includes("bankExplanation(row)"));
const ownerQuizzesUi = source("src/app/owner/quizzes/quizzes-client.tsx");
check("owner quiz UI renders explanation in search + preview", (ownerQuizzesUi.match(/question\.explanation/g) ?? []).length >= 3);

const migration = source("supabase/migrations/086_assessment_question_explanation.sql");
check("migration 086 is additive only", migration.includes("add column if not exists explanation") && !/update|delete|drop table/i.test(migration));

if (failures > 0) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log("\nall explanation/mistakes checks passed");
