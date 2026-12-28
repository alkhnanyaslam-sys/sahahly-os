import { normalizeArabic } from "@/lib/student-chat-core";

/**
 * نواة وكيل الشات المشتركة (طالب/مدرس/مالك) — منطق نقي قابل للاختبار.
 *
 * الهدف: فهم مصري طبيعي + سياق محادثة + تنفيذ آمن، من غير ما نكسر
 * بوابات المنصة. النموذج بيصيغ وبيحلل من حقائق محسوبة خادميًا بس،
 * وأي رقم بره الحقائق يوقع الرد. و«معرفش» الجافة ممنوعة: البديل
 * دايمًا سبب + أقرب حل عملي + سؤال واحد محدد عند الحاجة الحقيقية.
 */

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface ChatAction {
  label: string;
  href: string;
  kind: "open" | "done" | "confirm";
}

/** تنقية سياق المحادثة القادم من العميل: آخر 8 أدوار، نص قصير، بلا HTML. */
export function sanitizeHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatTurn[] = [];
  for (const item of raw.slice(-8)) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role;
    const text = (item as { text?: unknown }).text;
    if (role !== "user" && role !== "assistant") continue;
    if (typeof text !== "string") continue;
    const cleaned = text
      .replace(/<[^>]*>/g, " ")
      .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 600);
    if (cleaned) turns.push({ role, text: cleaned });
  }
  return turns;
}

export function historyText(history: ChatTurn[]): string {
  if (history.length === 0) return "";
  return history
    .map((turn) => `${turn.role === "user" ? "المستخدم" : "المساعد"}: ${turn.text}`)
    .join("\n");
}

const CONFIRM_WORDS = [
  "ايوه", "أيوه", "اه", "آه", "تمام", "موافق", "نفذ", "نفّذ", "اكد", "أكد",
  "اعملها", "اعمله", "ابعت", "انشر", "كمّل", "كمل", "yes", "ok",
];

/** تأكيد صريح قصير لفعل حساس معلّق من الدور اللي فات. */
export function isConfirmation(message: string): boolean {
  const norm = normalizeArabic(message);
  if (!norm || norm.split(" ").length > 4) return false;
  return CONFIRM_WORDS.some((word) => norm === normalizeArabic(word) || norm.startsWith(`${normalizeArabic(word)} `));
}

export function isCancellation(message: string): boolean {
  const norm = normalizeArabic(message);
  return ["لا", "لأ", "الغي", "إلغاء", "بلاش", "استنى", "وقف"].some(
    (word) => norm === normalizeArabic(word) || norm.startsWith(`${normalizeArabic(word)} `)
  );
}

/** اسم/عنوان مقتبس بين «» أو "" أو بعد كلمة اسمها/بعنوان. */
export function extractQuoted(message: string): string | null {
  const quoted = message.match(/[«"“]([^»"”]{2,80})[»"”]/);
  if (quoted?.[1]) return quoted[1].trim();
  const named = message.match(/(?:اسمها|اسمه|بعنوان|عنوانه|عنوانها)\s+([^\n،,.؟?]{2,60})/);
  return named?.[1]?.trim() || null;
}

export function extractNumber(message: string): number | null {
  const norm = normalizeArabic(message);
  const match = norm.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

/** تاريخ ISO صريح في الرسالة (YYYY-MM-DD) أو null. */
export function extractIsoDate(message: string): string | null {
  const match = message.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (!match) return null;
  const [, y, m, d] = match;
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return Number.isNaN(new Date(`${iso}T00:00:00Z`).getTime()) ? null : iso;
}

export type AgentIntent =
  | "create_group"
  | "create_assessment"
  | "search_students"
  | "whatsapp_report"
  | "start_quiz"
  | "review_mistakes"
  | "study_plan"
  | "summary"
  | "broadcast"
  | "report"
  | "chat";

const INTENT_PATTERNS: { intent: AgentIntent; verbs: string[]; nouns: string[] }[] = [
  { intent: "create_group", verbs: ["اعمل", "انشئ", "أنشئ", "ضيف", "افتح"], nouns: ["مجموعه", "مجموعة", "جروب", "فصل"] },
  { intent: "create_assessment", verbs: ["اعمل", "انشئ", "أنشئ", "جهز", "حضر"], nouns: ["واجب", "تقييم", "امتحان", "اختبار", "كويز"] },
  { intent: "search_students", verbs: ["دور", "ابحث", "هات", "وريني", "فين"], nouns: ["طالب", "طالبه", "طالبة"] },
  { intent: "whatsapp_report", verbs: ["ابعت", "جهز", "اعمل"], nouns: ["واتساب", "تقرير ولي", "اولياء", "أولياء"] },
  { intent: "start_quiz", verbs: ["ابدأ", "ابدا", "عاوز كويز", "عايز كويز", "اختبرني", "امتحني"], nouns: ["كويز", "اختبار", "اسئله", "أسئلة"] },
  { intent: "review_mistakes", verbs: ["راجع", "راجعلي", "عاوز اراجع"], nouns: ["اخطائي", "أخطائي", "غلطاتي", "اخطاء"] },
  { intent: "study_plan", verbs: ["اعمل", "اعملي", "جهز", "نظم"], nouns: ["خطه مذاكره", "خطة مذاكرة", "جدول مذاكره"] },
  { intent: "summary", verbs: ["لخص", "لخصلي", "اعمل ملخص"], nouns: ["ملخص", "تلخيص"] },
  { intent: "broadcast", verbs: ["ابعت", "انشر", "اعلن", "أعلن"], nouns: ["اعلان", "إعلان", "اشعار", "إشعار", "تنبيه عام"] },
  { intent: "report", verbs: ["اعمل تقرير", "هات تقرير", "لخصلي", "حلل"], nouns: ["تقرير", "تحليل", "ملخص النهاردة", "ملخص النهارده"] },
];

/** كشف نية تنفيذ من كلام مصري طبيعي — فعل + اسم، مش كلمة واحدة تائهة. */
export function detectIntent(message: string): AgentIntent {
  const norm = normalizeArabic(message);
  for (const { intent, verbs, nouns } of INTENT_PATTERNS) {
    const hasVerb = verbs.some((v) => norm.includes(normalizeArabic(v)));
    const hasNoun = nouns.some((n) => norm.includes(normalizeArabic(n)));
    if (hasVerb && hasNoun) return intent;
  }
  return "chat";
}

/**
 * بديل عملي بدل «معرفش»: سبب واضح + أقرب حل + خطوة تالية واحدة.
 * دي الصيغة الإلزامية لأي تعذر (نقص معلومة/حد باقة/صلاحية/بيانات فاضية).
 */
export function practicalFallback(input: {
  reason: string;
  alternative: string;
  question?: string;
}): string {
  const lines = [input.reason, `اللي أقدر أعمله دلوقتي: ${input.alternative}`];
  if (input.question) lines.push(input.question);
  return lines.join("\n");
}

/** أرقام الرد لازم تكون من الحقائق — حارس ضد اختراع النموذج. */
export function numbersGrounded(reply: string, facts: string): boolean {
  const normalizeDigits = (value: string) =>
    value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const factNumbers = new Set(
    (normalizeDigits(facts).match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n)))
  );
  const replyNumbers = normalizeDigits(reply).match(/\d+(?:\.\d+)?/g) ?? [];
  return replyNumbers.every((n) => factNumbers.has(String(Number(n))));
}

/**
 * برومبت الوكيل القوي: تحليل خطوة بخطوة داخليًا، رد مصري واثق مباشر،
 * من الحقائق بس، وبديل عملي بدل الرفض الجاف.
 */
export function buildAgentPrompt(input: {
  roleLabel: string;
  facts: string;
  history: ChatTurn[];
  message: string;
  capabilities: string;
}): string {
  return [
    `إنت ${input.roleLabel} داخل منصة نظملي — وكيل قوي بيفهم العربي المصري الطبيعي وبيتكلم عادي بثقة وود.`,
    "حلّل السؤال خطوة بخطوة في دماغك الأول: المستخدم عاوز إيه فعلًا؟ إيه من الحقائق بيجاوب؟ وإيه أقرب خطوة عملية؟",
    "جاوب مباشرة من الحقائق اللي تحت بس. ممنوع تخترع رقم أو اسم أو نتيجة مش موجودة فيها، وممنوع تدّعي تنفيذ حاجة ما اتنفذتش.",
    "ممنوع تقول «معرفش» أو «مش متاح» وتسكت. لو معلومة ناقصة: قول السبب بجملة، وادّي أقرب حل عملي من الحقائق، واسأل سؤالًا واحدًا محددًا بس لو فعلًا محتاجه عشان تكمل.",
    "لو السؤال تحليلي (ليه/إزاي أتحسن/قارن) ادّي تحليلًا مرتبًا: الوضع الحالي من الأرقام، السبب الأرجح، وخطوة عملية واحدة تالية.",
    `قدراتك التنفيذية: ${input.capabilities}`,
    "لو المستخدم طلب تنفيذًا من قدراتك، اشرح إنك هتنفذه واطلب البيانات الناقصة بس — التنفيذ الفعلي بيتم خادميًا مش من كلامك.",
    "",
    "الحقائق الحقيقية:",
    input.facts || "(مفيش حقائق متاحة لصلاحية المستخدم ده)",
    ...(input.history.length
      ? ["", "سياق المحادثة اللي فاتت:", historyText(input.history)]
      : []),
    "",
    `رسالة المستخدم دلوقتي: ${input.message}`,
    "",
    "ردك بالعربي المصري، مختصر وواضح، من غير مقدمات طويلة.",
  ].join("\n");
}
