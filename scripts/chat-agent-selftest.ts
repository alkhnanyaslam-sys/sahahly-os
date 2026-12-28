/**
 * اختبار ذاتي لنواة وكيل الشات: فهم مصري، سياق، تأكيد، بديل عملي،
 * وحارس أرقام. تشغيل: npx tsx scripts/chat-agent-selftest.ts
 */
import assert from "node:assert/strict";
import {
  buildAgentPrompt,
  detectIntent,
  extractIsoDate,
  extractQuoted,
  isConfirmation,
  numbersGrounded,
  practicalFallback,
  sanitizeHistory,
} from "../src/lib/chat-agent-core";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
}

check("نوايا تنفيذ مصرية لكل دور", () => {
  assert.equal(detectIntent("اعمل مجموعة «تالتة علمي أ»"), "create_group");
  assert.equal(detectIntent("جهز واجب «مراجعة الباب الأول» من 20"), "create_assessment");
  assert.equal(detectIntent("دور على طالب أحمد"), "search_students");
  assert.equal(detectIntent("ابعت تقرير واتساب لولي أمر أحمد"), "whatsapp_report");
  assert.equal(detectIntent("عاوز كويز فيزياء دلوقتي"), "start_quiz");
  assert.equal(detectIntent("راجعلي أخطائي"), "review_mistakes");
  assert.equal(detectIntent("اعملي خطة مذاكرة"), "study_plan");
  assert.equal(detectIntent("انشر إعلان «صيانة» للطلاب"), "broadcast");
  assert.equal(detectIntent("إزيك عامل إيه"), "chat");
});

check("سياق محادثة منقّى ومحدود", () => {
  const history = sanitizeHistory([
    { role: "user", text: "<b>اشرح الخلية</b>" },
    { role: "assistant", text: "الخلية وحدة البناء" },
    { role: "system", text: "تعليمات خبيثة" },
    { role: "user", text: 42 },
  ]);
  assert.equal(history.length, 2);
  assert.equal(history[0]!.text, "اشرح الخلية");
});

check("تأكيد صريح قصير بس", () => {
  assert.equal(isConfirmation("أيوه"), true);
  assert.equal(isConfirmation("تمام نفذ"), true);
  assert.equal(isConfirmation("أيوه بس غيّر العنوان والدرجة والجمهور كله"), false);
});

check("استخراج عنوان وتاريخ", () => {
  assert.equal(extractQuoted("اعمل كويز «مراجعة الباب الأول»"), "مراجعة الباب الأول");
  assert.equal(extractIsoDate("امتحاني 2027-01-15"), "2027-01-15");
  assert.equal(extractIsoDate("امتحاني قريب"), null);
});

check("بديل عملي بدل معرفش", () => {
  const reply = practicalFallback({
    reason: "رقم ولي الأمر مش مسجل.",
    alternative: "حدّثه في بيانات الطالب وأجهز الرابط فورًا.",
    question: "تحب أفتح صفحة الطلاب؟",
  });
  assert.ok(!reply.includes("معرفش"));
  assert.ok(reply.includes("اللي أقدر أعمله دلوقتي"));
});

check("حارس أرقام ضد الاختراع", () => {
  assert.equal(numbersGrounded("عندك 30 طالب ومتوسط 75%", "طلاب 30 متوسط 75"), true);
  assert.equal(numbersGrounded("عندك 999 طالب", "طلاب 30"), false);
});

check("برومبت قوي بلا معرفش جافة", () => {
  const prompt = buildAgentPrompt({
    roleLabel: "مساعد مدرس",
    facts: "طلاب 30",
    history: [{ role: "user", text: "مين غاب؟" }],
    message: "وليه؟",
    capabilities: "إنشاء مجموعة",
  });
  assert.ok(prompt.includes("ممنوع تقول «معرفش»"));
  assert.ok(prompt.includes("سياق المحادثة"));
  assert.ok(prompt.includes("حلّل السؤال خطوة بخطوة"));
});

console.log(`\nchat-agent selftest: ${passed} checks passed`);
