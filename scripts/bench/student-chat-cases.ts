/**
 * حالات مساعد مذاكرة الطالب: استرجاع موثق أولًا، ورفض أي رد نموذج
 * يناقض الإجابة المخزّنة، وحارس كشف إجابة الاختبار الجاري.
 */
import {
  asksActiveExamAnswer,
  chatKeywords,
  composeNotFoundReply,
  composeStoredReply,
  detectSubjectMention,
  escapeIlikeKeyword,
  isReliableMatch,
  matchesActiveQuestion,
  normalizeArabic,
  sanitizeChatMessage,
  scoreChatRow,
  storedAnswerText,
  validateModelReply,
  type ChatBankRow,
} from "../../src/lib/student-chat-core";

let failures = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "ok" : "FAIL"} ${name}`);
  if (!ok) failures++;
}

const row: ChatBankRow = {
  id: "00000000-0000-0000-0000-000000000001",
  subject: "الأحياء",
  topic: "الخلية ووظائفها",
  question: "أي العضيات التالية مسؤولة عن إنتاج الطاقة في الخلية؟",
  options: ["الريبوسوم", "الميتوكوندريا", "جهاز جولجي", "النواة"],
  correct_index: 1,
  model_answer: "الميتوكوندريا",
  explanation: "الميتوكوندريا بتنتج ATP بالتنفس الخلوي.",
  source_book: "داخلي",
};

// تطبيع وتنقية
check("normalize hamza/taa", normalizeArabic("الإجابة الصحيحة") === "الاجابه الصحيحه");
check("normalize digits", normalizeArabic("٣ أسئلة") === "3 اسيله");
check("sanitize strips html", !sanitizeChatMessage("<b>اشرح</b> الخلية").includes("<"));
check(
  "sanitize caps length",
  sanitizeChatMessage("س".repeat(2000)).length === 600
);
check("escape ilike wildcards", escapeIlikeKeyword("100%_x,(y)") === "100 x y");

// كلمات مفتاحية بلا كلمات وقف وبلا «ال»
const keywords = chatKeywords("اشرح لي إنتاج الطاقة في الخلية");
check("keywords drop stopwords", !keywords.includes("اشرح") && !keywords.includes("في"));
check("keywords bare al", keywords.includes("خليه") || keywords.includes("خلية"));

// تسجيل وعتبة ثقة
const strong = scoreChatRow(row, "إنتاج الطاقة في الخلية مسؤولية أي عضية؟", keywords);
check("strong match reliable", isReliableMatch(strong, keywords));
const weakKeywords = chatKeywords("تاريخ بناء الأهرامات الفرعونية");
const weak = scoreChatRow(row, "تاريخ بناء الأهرامات الفرعونية", weakKeywords);
check("weak match rejected", !isReliableMatch(weak, weakKeywords));
const pasted = scoreChatRow(row, row.question, chatKeywords(row.question));
check("pasted question reliable", isReliableMatch(pasted, chatKeywords(row.question)));

// الرد المخزّن يغلب: الإجابة والشرح بنصهما
check("stored answer from options", storedAnswerText(row) === "الميتوكوندريا");
const stored = composeStoredReply(row);
check("stored reply has answer", stored.includes("الإجابة الصحيحة الموثقة: الميتوكوندريا"));
check("stored reply has explanation", stored.includes("بتنتج ATP"));
const noExplanation = composeStoredReply({ ...row, explanation: null });
check("no explanation said plainly", noExplanation.includes("مفيش شرح مخزّن"));

// عدم التوفر صريح بلا اختراع
const notFound = composeNotFoundReply(["الأحياء", "الفيزياء"]);
check("not found is explicit", notFound.includes("مش هخترع"));
check("not found lists subjects", notFound.includes("الأحياء"));

// تحقق رد النموذج: لازم يذكر الإجابة المخزّنة
check(
  "model reply with stored answer accepted",
  validateModelReply("الإجابة هي الميتوكوندريا لأنها بتنتج الطاقة.", row) !== null
);
check(
  "model reply contradicting stored answer rejected",
  validateModelReply("الإجابة الصحيحة هي الريبوسوم لأنه بينتج البروتين.", row) === null
);
check(
  "model reply links stripped",
  !(validateModelReply("الميتوكوندريا هي الإجابة https://example.com/x", row) ?? "").includes(
    "http"
  )
);

// حارس الاختبار الجاري
check(
  "active question match blocked",
  matchesActiveQuestion("أي العضيات مسؤولة عن إنتاج الطاقة في الخلية؟", [row.question])
);
check(
  "unrelated message not blocked",
  !matchesActiveQuestion("اشرح درس الوراثة والجينات", [row.question])
);
check("explicit exam answer request", asksActiveExamAnswer("إيه إجابة سؤال الامتحان اللي بحله؟"));
check("normal study question allowed", !asksActiveExamAnswer("اشرح لي درس الخلية"));

// كشف مادة مذكورة
check(
  "subject mention detected",
  detectSubjectMention("عندي سؤال في الفيزياء عن الحركة", ["الفيزياء", "الأحياء"]) === "الفيزياء"
);
check(
  "no subject mention",
  detectSubjectMention("اشرح لي الدرس ده", ["الفيزياء"]) === null
);

if (failures > 0) {
  console.log(`FAIL ${failures} student-chat case(s)`);
  process.exit(1);
}
console.log("ok all student-chat cases");
