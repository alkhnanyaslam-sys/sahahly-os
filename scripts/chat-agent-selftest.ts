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
import {
  ACTIVE_ASSESSMENT_REFUSAL,
  CHAT_GUARD_UNAVAILABLE_REFUSAL,
  EXAM_ROUND_GUARD_WINDOW_MS,
  isActiveExamRound,
  isActiveQuizSession,
  resolveChatGuard,
} from "../src/lib/student-chat-core";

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

check("حارس جولة الامتحان: نافذة 3 ساعات ثم مهجورة", () => {
  const now = Date.parse("2026-12-28T20:00:00Z");
  const ago = (ms: number) => new Date(now - ms).toISOString();
  assert.equal(isActiveExamRound(ago(5 * 60_000), now), true);
  assert.equal(isActiveExamRound(ago(EXAM_ROUND_GUARD_WINDOW_MS - 1000), now), true);
  assert.equal(isActiveExamRound(ago(EXAM_ROUND_GUARD_WINDOW_MS + 1000), now), false);
  assert.equal(isActiveExamRound(ago(24 * 60 * 60_000), now), false);
  assert.equal(isActiveExamRound(null, now), false);
});

check("حارس الكويز: حد زمني + سماح، وبلا حد سقف لا أبدي", () => {
  const now = Date.parse("2026-12-28T20:00:00Z");
  const agoMin = (m: number) => new Date(now - m * 60_000).toISOString();
  assert.equal(isActiveQuizSession(agoMin(30), 60, now), true);
  assert.equal(isActiveQuizSession(agoMin(119), 60, now), true);
  assert.equal(isActiveQuizSession(agoMin(121), 60, now), false);
  assert.equal(isActiveQuizSession(agoMin(60), null, now), true);
  assert.equal(isActiveQuizSession(agoMin(181), null, now), false);
  assert.equal(isActiveQuizSession(null, 60, now), false);
});

check("قرار الحارس: شرح محجوب جاريًا ومجهولًا، حساب وأفعال شغالة", () => {
  // الشرح المنهجي: حجب شامل مهما أعيدت صياغة السؤال.
  assert.equal(resolveChatGuard("active", false), "block_active");
  // تعذر التحقق: قفل fail-closed للشرح فقط.
  assert.equal(resolveChatGuard("unknown", false), "block_unknown");
  assert.equal(resolveChatGuard("none", false), "allow");
  // أسئلة الحساب والأفعال لا تتكسر في أي حالة.
  assert.equal(resolveChatGuard("active", true), "allow");
  assert.equal(resolveChatGuard("unknown", true), "allow");
  assert.equal(resolveChatGuard("none", true), "allow");
});

check("رفض الحارس بلا إجابة وبلا تلميح حل", () => {
  for (const refusal of [ACTIVE_ASSESSMENT_REFUSAL, CHAT_GUARD_UNAVAILABLE_REFUSAL]) {
    assert.ok(!refusal.includes("استبعد"));
    assert.ok(!refusal.includes("القاعدة"));
    assert.ok(!refusal.includes("الإجابة الصحيحة هي"));
  }
  assert.ok(ACTIVE_ASSESSMENT_REFUSAL.includes("بعد التسليم"));
});

console.log(`\nchat-agent selftest: ${passed} checks passed`);
