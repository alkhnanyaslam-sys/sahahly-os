#!/usr/bin/env node
/**
 * اختبار ذاتي لخط إدخال الأسئلة (src/lib/ingestion) من غير تثبيت حزم
 * ومن غير شبكة أو قاعدة بيانات: Gemini وstore بيتحقنوا كبدائل.
 * العينات كلها من إنشاء الاختبار، مفيش نصوص كتب تجارية.
 *
 * التشغيل: node scripts/ingestion-selftest.mjs
 * بيطبع PASS/FAIL لكل حالة وبيخرج بكود غير صفري لو أي حالة فشلت.
 */
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// محمّل صغير: استيرادات المشروع بلا امتداد (./dedup) بتتحل لـ.ts،
// وNode 24 بيجرّد الأنواع بنفسه. كده الاختبار بيشتغل من غير tsx.
register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !/\\.(ts|mjs|js|json)$/.test(specifier)) {
    const url = new URL(specifier + ".ts", context.parentURL);
    if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
  }
  return next(specifier, context);
}`)
);

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const dedup = await imp("src/lib/ingestion/dedup.ts");
const validate = await imp("src/lib/ingestion/validate.ts");
const extract = await imp("src/lib/ingestion/extract.ts");
const solve = await imp("src/lib/ingestion/solve.ts");
const pipeline = await imp("src/lib/ingestion/pipeline.ts");

let passed = 0;
let failed = 0;
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/* ---------------- dedup ---------------- */
const q1 = { question: "ما سرعة جسم يقطع ٥٠ مترًا في ٥ ثوانٍ؟", options: ["10 م/ث", "5 م/ث", "25 م/ث", "50 م/ث"], type: "mcq" };
const q1Copy = { question: "ما سرعه جسم يقطع 50 مترا في 5 ثوان؟", options: ["5 م/ث", "10 م/ث", "50 م/ث", "25 م/ث"], type: "mcq" };
const qDiffNumbers = { question: "ما سرعة جسم يقطع ١٠٠ مترًا في ٥ ثوانٍ؟", options: q1.options, type: "mcq" };
check("dedup: تشكيل/همزات/أرقام هندية/ترتيب اختيارات = نفس البصمة",
  dedup.questionFingerprint(q1) === dedup.questionFingerprint(q1Copy));
check("dedup: اختلاف الأرقام = سؤال مختلف",
  dedup.questionFingerprint(q1) !== dedup.questionFingerprint(qDiffNumbers));
check("dedup: بصمة SHA-256 سداسية 64 حرف",
  /^[0-9a-f]{64}$/.test(dedup.questionFingerprint(q1)));
check("dedup: normalizeDigits توحّد ٠١٢ و۰۱۲",
  dedup.normalizeDigits("٠١٢٣۴۵۶") === "0123456");
const groups = dedup.groupDuplicates([q1, qDiffNumbers, q1Copy]);
check("dedup: groupDuplicates يجمع المكرر", [...groups.values()].some((g) => g.length === 2));

/* ---------------- validate ---------------- */
check("validate: سؤال سليم يعدي",
  validate.validateQuestion({ question: q1.question, type: "mcq", options: q1.options, correctIndex: 0 }).ok);
check("validate: سؤال فارغ يترفض",
  !validate.validateQuestion({ question: "  ", type: "mcq", options: [] }).ok);
check("validate: اختيارات ناقصة تترفض",
  validate.validateQuestion({ question: "ما عاصمة مصر العربية؟", type: "mcq", options: ["القاهرة"] })
    .issues.some((i) => i.code === "options_missing"));
check("validate: إجابة خارج الاختيارات تترفض",
  validate.validateQuestion({ question: "ما عاصمة مصر العربية؟", type: "mcq", options: ["القاهرة", "الجيزة"], correctIndex: 5 })
    .issues.some((i) => i.code === "answer_out_of_range"));
const figureNoImage = validate.validateQuestion({
  question: "من الشكل المقابل، ما قيمة المقاومة المكافئة؟",
  type: "figure", options: ["2 أوم", "4 أوم"], correctIndex: 0, figureRef: null, needsFigure: true,
});
check("validate: سؤال بصورة بلا صورة يتحجز", !figureNoImage.ok &&
  figureNoImage.issues.some((i) => i.code.includes("figure")));
check("validate: سؤال بصورة مربوطة يعدي",
  validate.validateQuestion({
    question: "من الشكل المقابل، ما قيمة المقاومة المكافئة؟",
    type: "figure", options: ["2 أوم", "4 أوم"], correctIndex: 0, figureRef: "fig-1", needsFigure: true,
  }).ok);
check("validate: «مما سبق» من غير سياق يتحجز",
  validate.validateQuestion({ question: "مما سبق، استنتج العلاقة بين السرعة والزمن", type: "short_answer" })
    .issues.some((i) => i.code === "previous_reference"));
check("validate: معادلة تالفة (أقواس) تتحجز",
  validate.validateQuestion({ question: "احسب قيمة (3 + 4 × 2", type: "problem" })
    .issues.some((i) => i.code === "equation_damaged"));

/* قطعة مشتركة: سؤالان على نفس القطعة، النص مرفق بالأول */
const passageBatch = [
  { question: "ما الفكرة الرئيسية في القطعة السابقة؟", type: "passage", options: ["أ", "ب"], passageRef: "p1", passageText: "نص قطعة من إنشاء الاختبار عن الماء ودورته في الطبيعة." },
  { question: "ما معنى كلمة «تبخر» في القطعة السابقة؟", type: "passage", options: ["أ", "ب"], passageRef: "p1", passageText: null },
];
const batchVerdicts = validate.validateBatch(passageBatch);
check("validate: قطعة مشتركة مربوطة في الدفعة تعدي", batchVerdicts.every((v) => v.ok),
  JSON.stringify(batchVerdicts.map((v) => v.issues)));
check("validate: قطعة مش موجودة خالص تتحجز",
  !validate.validateBatch([{ ...passageBatch[0], passageText: null }])[0].ok);

/* ---------------- extract: تقسيم وربط إجابات وحقن ---------------- */
const longText = Array.from({ length: 60 }, (_, i) =>
  `${i + 1}- سؤال تجريبي رقم ${i + 1} عن موضوع دراسي عام يستحق سطرًا كاملًا للاختبار؟`).join("\n\n");
const chunks = extract.chunkText(longText, { maxChars: 800 });
check("extract: تقسيم نص طويل لأجزاء بسقف حروف",
  chunks.length > 1 && chunks.every((c) => (c.text ?? "").length <= 900));

const sampleQuestions = [
  { printedNumber: "1", question: "ما ناتج 2 + 3؟", type: "mcq", options: ["4", "5", "6", "7"], correctIndex: null, answerText: null, explanation: null, subject: "الرياضيات", grade: null, term: null, unit: null, lesson: null, difficulty: null, page: 3, figureRef: null, passageRef: null, passageText: null, needsFigure: false, answerOrigin: "missing" },
  { printedNumber: "2", question: "ما ناتج 4 × 2؟", type: "mcq", options: ["6", "8", "10", "12"], correctIndex: 1, answerText: "8", explanation: null, subject: "الرياضيات", grade: null, term: null, unit: null, lesson: null, difficulty: null, page: 3, figureRef: null, passageRef: null, passageText: null, needsFigure: false, answerOrigin: "book_key" },
  { printedNumber: "3", question: "ما ناتج 9 - 4؟", type: "mcq", options: ["3", "4", "5", "6"], correctIndex: null, answerText: null, explanation: null, subject: "الرياضيات", grade: null, term: null, unit: null, lesson: null, difficulty: null, page: 3, figureRef: null, passageRef: null, passageText: null, needsFigure: false, answerOrigin: "missing" },
];
const key = extract.parseAnswerKeyText("إجابات: 1- ب، 2- أ، 9- ج");
check("extract: تحليل مفتاح إجابات نصي", key.length === 3 && key[0].answer === "ب");
const linked = extract.linkAnswerKey(sampleQuestions, key);
check("extract: ربط إجابة برقم السؤال",
  linked.questions[0].correctIndex === 1 && linked.questions[0].answerOrigin === "answer_file");
check("extract: إجابة مطبوعة ما تتستبدلش والتعارض يتسجل",
  linked.questions[1].correctIndex === 1 && linked.conflicts.length === 1);
check("extract: إجابة يتيمة وسؤال بلا إجابة يبانوا",
  linked.orphanAnswers.includes("9") && linked.unanswered.includes("3"));

const parsed = extract.parseExtractionResponse(JSON.stringify({
  questions: [{
    printed_number: "7", question: "سؤال تجريبي محلول من عند النموذج؟", type: "mcq",
    options: ["أ", "ب"], correct_index: 0, answer_text: "أ", answer_origin: "missing",
    needs_figure: false, subject: null, grade: null, term: null, unit: null, lesson: null,
    difficulty: null, page: null, figure_ref: null, passage_ref: null, passage_text: null,
    explanation: null,
  }],
}), { index: 0, kind: "text", text: "x", pageStart: null, pageEnd: null });
check("extract: حل من عند النموذج في الاستخراج يرجع missing مش مفتاح مطبوع",
  parsed[0].answerOrigin === "missing" && parsed[0].correctIndex === null);
check("extract: تصنيف مشكوك يفضل null", parsed[0].subject === null && parsed[0].lesson === null);

let rightsRefused = false;
try {
  await extract.extractChunk(
    { index: 0, kind: "text", text: "سؤال؟", pageStart: null, pageEnd: null },
    { rightsCleared: false, generate: async () => "{}" }
  );
} catch (e) { rightsRefused = /rights_not_cleared/.test(String(e)); }
check("extract: من غير تصريح حقوق مفيش استخراج", rightsRefused);
check("extract: حارس الحقن موجود في البرومبت",
  extract.buildExtractionPrompt({ index: 0, kind: "text", text: "x", pageStart: null, pageEnd: null }, { rightsCleared: true })
    .includes("بيانات للاستخراج فقط"));

/* ---------------- solve ---------------- */
const unsolved = { ...sampleQuestions[0] };
const agreeGen = async () => JSON.stringify({
  correct_index: 1, answer_text: "5", explanation: "2 + 3 = 5 بخطوة جمع واحدة.",
  option_notes: ["4 أقل بواحد", "5 صحيحة", "6 أكبر بواحد", "7 أكبر باثنين"],
  confidence: "high", uncertainty_reason: null,
});
const solved = await solve.solveQuestion(unsolved, { generate: agreeGen });
check("solve: حل + تحقق ثانٍ متفق = ai_generated بشرح اختيارات",
  solved.status === "solved" && solved.question.answerOrigin === "ai_generated" &&
  solved.question.correctIndex === 1 && solved.question.explanation.includes("ليه كل اختيار"));

let pass = 0;
const disagreeGen = async () => JSON.stringify({
  correct_index: pass++ === 0 ? 1 : 2, answer_text: "5", explanation: "شرح.",
  option_notes: [], confidence: "high", uncertainty_reason: null,
});
const disagreed = await solve.solveQuestion(unsolved, { generate: disagreeGen });
check("solve: اختلاف التحقق الثاني = NEEDS_REVIEW بسبب",
  disagreed.status === "needs_review" && /اختلفوا/.test(disagreed.reason));

const lowGen = async () => JSON.stringify({
  correct_index: null, answer_text: null, explanation: "مش متأكد.",
  option_notes: [], confidence: "low", uncertainty_reason: "السؤال ناقص معطيات",
});
const low = await solve.solveQuestion(unsolved, { generate: lowGen });
check("solve: ثقة منخفضة = NEEDS_REVIEW من غير اختراع",
  low.status === "needs_review" && low.question.correctIndex === null);

const original = { ...sampleQuestions[1] };
const kept = await solve.solveQuestion(original, {
  checkConflict: true,
  generate: async () => JSON.stringify({
    correct_index: 0, answer_text: "6", explanation: "حل مختلف.",
    option_notes: [], confidence: "high", uncertainty_reason: null,
  }),
});
check("solve: إجابة أصلية ما تتستبدلش والتعارض يتسجل",
  kept.status === "kept_original" && kept.question.correctIndex === 1 && Boolean(kept.conflict));

/* ---------------- pipeline: حقوق وstore وهمي ---------------- */
check("rights: رسمي/داخلي يعدي",
  pipeline.rightsCleared({ status: "official", basis: null }) &&
  pipeline.rightsCleared({ status: "internal", basis: null }));
check("rights: مرخّص موثق بسند يعدي، من غير سند لأ",
  pipeline.rightsCleared({ status: "licensed_documented", basis: "عقد ترخيص رقم كذا" }) &&
  !pipeline.rightsCleared({ status: "licensed_documented", basis: null }));
check("rights: تجاري غير موثق ومجهول يتحجزوا",
  !pipeline.rightsCleared({ status: "commercial_undocumented", basis: null }) &&
  !pipeline.rightsCleared({ status: "unknown", basis: null }));

function fakeStore() {
  const rows = new Map();
  const progress = new Map();
  const links = [];
  return {
    rows, progress, links,
    async getProgress(id) { return progress.get(id) ?? null; },
    async saveProgress(p) { progress.set(p.fileId, { ...p }); },
    async findByFingerprint(fp) {
      for (const row of rows.values()) if (row.fingerprint === fp) return { id: row.id };
      return null;
    },
    async insertStaging(row) {
      if (rows.has(row.idempotency_key)) return { id: rows.get(row.idempotency_key).id, duplicate: true };
      const id = `row-${rows.size + 1}`;
      rows.set(row.idempotency_key, { ...row, id });
      return { id, duplicate: false };
    },
    async linkDuplicateSource(id, source) { links.push({ id, source }); },
  };
}

const fakeExtract = async () => sampleQuestions.map((q) => ({ ...q }));
const store1 = fakeStore();
const blocked = await pipeline.processFile(
  { id: "f-commercial", name: "كتاب تجاري.pdf", kind: "text", text: "نص", rights: { status: "commercial_undocumented", basis: null } },
  { store: store1, extractChunkFn: fakeExtract, solveFn: async (q) => ({ status: "needs_review", question: q, reason: "x", attempt: null }), sleep: async () => {} }
);
check("pipeline: تجاري غير موثق يتحجز NEEDS_REVIEW من غير استخراج أو تخزين",
  blocked.state === "needs_review" && store1.rows.size === 0 && /تجاري/.test(blocked.reason));

const store2 = fakeStore();
const officialFile = {
  id: "f-official", name: "امتحان رسمي.txt", kind: "text",
  text: "1- ما ناتج 2 + 3؟\n2- ما ناتج 4 × 2؟\n3- ما ناتج 9 - 4؟",
  rights: { status: "official", basis: "ورقة وزارة" },
  hints: { subject: "الرياضيات" },
  answerKeyText: "1- ب",
};
const deps2 = {
  store: store2, extractChunkFn: fakeExtract, sleep: async () => {},
  solveFn: async (q) => ({
    status: "solved", verifiedBySecondPass: true, attempt: null,
    question: { ...q, correctIndex: 2, answerText: q.options[2], explanation: "شرح", answerOrigin: "ai_generated" },
  }),
};
const done = await pipeline.processFile(officialFile, deps2);
check("pipeline: ملف رسمي يكتمل ويتخزن في staging",
  done.state === "completed" && done.stored === 3 && store2.rows.size === 3,
  JSON.stringify(done));
const storedRows = [...store2.rows.values()];
check("pipeline: ربط مفتاح الإجابات وحل الباقي بأصول مميزة",
  storedRows.some((r) => r.answer_origin === "answer_file") &&
  storedRows.some((r) => r.answer_origin === "book_key") &&
  storedRows.some((r) => r.answer_origin === "ai_generated" && r.answer_status === "derived"));

/* إعادة نفس الملف: idempotent، مكررات بتتربط بمصدرها ومفيش صفوف جديدة */
const again = await pipeline.processFile({ ...officialFile, id: "f-official-2", name: "نسخة تانية.txt" }, deps2);
check("pipeline: إعادة الإدخال مكررات مربوطة من غير صفوف جديدة",
  again.duplicates === 3 && store2.rows.size === 3 && store2.links.length === 3,
  JSON.stringify(again));

/* استكمال من آخر جزء بعد فشل */
const store3 = fakeStore();
let extractCalls = 0;
const flakyExtract = async (chunk) => {
  extractCalls += 1;
  if (chunk.index === 1 && extractCalls <= 3) throw new Error("503 مؤقت");
  return [{ ...sampleQuestions[chunk.index % 3], question: `سؤال الجزء ${chunk.index} التجريبي الكامل؟`, printedNumber: String(chunk.index + 1) }];
};
const multiFile = {
  id: "f-multi", name: "ملف طويل.txt", kind: "text",
  text: longText, rights: { status: "internal", basis: null }, hints: { subject: "الرياضيات" },
};
const deps3 = { store: store3, extractChunkFn: flakyExtract, sleep: async () => {}, limits: { maxRetriesPerChunk: 1, retryDelayMs: 1, maxCharsPerChunk: 800 },
  solveFn: deps2.solveFn };
const firstRun = await pipeline.processFile(multiFile, deps3);
check("pipeline: فشل جزء يوقف عند التقدم المحفوظ",
  (firstRun.state === "partial" || firstRun.state === "failed") &&
  store3.progress.get("f-multi").nextChunkIndex === 1,
  JSON.stringify(firstRun));
const secondRun = await pipeline.processFile(multiFile, deps3);
check("pipeline: الاستكمال يكمل من آخر جزء لحد الاكتمال",
  secondRun.state === "completed" && secondRun.chunksProcessed >= 1,
  JSON.stringify(secondRun));

/* سؤال بصورة بلا صورة جوه الخط: يتحجز مراجعة ومبيتحلش */
const store4 = fakeStore();
let solveCalled = false;
const figureRun = await pipeline.processFile(
  { id: "f-fig", name: "ورقة رسمية.txt", kind: "text", text: "سؤال شكل", rights: { status: "official", basis: null }, hints: { subject: "الفيزياء" } },
  { store: store4, sleep: async () => {},
    extractChunkFn: async () => [{ ...sampleQuestions[0], question: "من الشكل المقابل ما قيمة المقاومة؟", type: "figure", needsFigure: true, figureRef: null, subject: "الفيزياء" }],
    solveFn: async (q) => { solveCalled = true; return { status: "needs_review", question: q, reason: "x", attempt: null }; } }
);
const figRow = [...store4.rows.values()][0];
check("pipeline: سؤال بصورة بلا صورة يتحجز NEEDS_REVIEW ومبيتحلش",
  figureRun.needsReview === 1 && figRow.status === "needs_review" && !solveCalled);

/* ---------------- drive config + service account ---------------- */
const drive = await imp("src/lib/ingestion/drive.ts");
const driveEnvNames = [
  "GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_REFRESH_TOKEN",
  "GOOGLE_DRIVE_ACCESS_TOKEN", "GOOGLE_DRIVE_FOLDER_ID",
];
for (const n of driveEnvNames) delete process.env[n];

const emptyReport = drive.driveConfigReport();
check("drive: من غير مفاتيح = غير مهيأ والناقص مذكور بالاسم",
  !emptyReport.configured && emptyReport.mode === "none" &&
  emptyReport.missing.includes("GOOGLE_SERVICE_ACCOUNT_JSON") &&
  /غير مهيأ/.test(emptyReport.summary));
check("drive: تقرير الإعدادات عمره ما بيحتوي قيم أسرار",
  emptyReport.items.every((i) => !("value" in i)));

process.env.GOOGLE_OAUTH_CLIENT_ID = "cid";
const partialReport = drive.driveConfigReport();
check("drive: OAuth ناقص جزئيًا بيعرض باقي الناقص",
  !partialReport.configured &&
  partialReport.missing.includes("GOOGLE_OAUTH_REFRESH_TOKEN"));
delete process.env.GOOGLE_OAUTH_CLIENT_ID;

/* مفتاح RSA مولّد في الاختبار + fetch وهمي: JWT موقع صح وscope قراءة بس */
const { generateKeyPairSync, createVerify } = await import("node:crypto");
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({
  client_email: "nazemly-ingestion@example.iam.gserviceaccount.com",
  private_key: pem,
  token_uri: "https://oauth2.googleapis.com/token",
});
process.env.GOOGLE_DRIVE_FOLDER_ID = "folder123";
const saReport = drive.driveConfigReport();
check("drive: service account JSON = مهيأ بالطريقة الموصى بها",
  saReport.configured && saReport.mode === "service_account" && saReport.folderIdSet);

let capturedAssertion = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  capturedAssertion = new URLSearchParams(init.body).get("assertion");
  return new Response(JSON.stringify({ access_token: "tok-test", expires_in: 3600 }), { status: 200 });
};
const tok = await drive.getDriveAccessToken();
globalThis.fetch = realFetch;
const [h, c, sig] = capturedAssertion.split(".");
const claims = JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
check("drive: JWT الـservice account موقع RS256 وscope=drive.readonly بس",
  tok === "tok-test" &&
  claims.scope === "https://www.googleapis.com/auth/drive.readonly" &&
  claims.iss === "nazemly-ingestion@example.iam.gserviceaccount.com" &&
  createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, Buffer.from(sig, "base64url")));

/* base64 JSON وزوج EMAIL+KEY بيشتغلوا كمان */
process.env.GOOGLE_SERVICE_ACCOUNT_JSON = Buffer.from(JSON.stringify({
  client_email: "a@b.iam.gserviceaccount.com", private_key: pem,
})).toString("base64");
check("drive: GOOGLE_SERVICE_ACCOUNT_JSON يقبل base64",
  drive.serviceAccountKey()?.clientEmail === "a@b.iam.gserviceaccount.com");
delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "a@b.iam.gserviceaccount.com";
process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY = pem.replace(/\n/g, "\\n");
check("drive: زوج EMAIL+PRIVATE_KEY مع \\n حرفية بيتصلح",
  drive.serviceAccountKey()?.privateKey.includes("BEGIN PRIVATE KEY") &&
  drive.driveAuthMode() === "service_account");
process.env.GOOGLE_SERVICE_ACCOUNT_JSON = "{مش json";
let badJsonThrew = false;
try { drive.serviceAccountKey(); } catch { badJsonThrew = true; }
check("drive: JSON تالف = خطأ واضح مش فشل صامت", badJsonThrew);
for (const n of driveEnvNames) delete process.env[n];

console.log(`\n${passed} PASS, ${failed} FAIL`);
process.exit(failed === 0 ? 0 : 1);
