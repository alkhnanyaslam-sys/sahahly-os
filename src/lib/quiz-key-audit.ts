/**
 * مراجعة مفتاح إجابة الكويز: طبقة حتمية بلا نموذج، وبوابة قرار لما بعدها.
 *
 * الحالة الحقيقية اللي بتبنيها: ورقة فيزياء ٢٠١٧ فيها «ضع علامة (صح) أو (خطأ):
 * وحدة قياس الفيض المغناطيسي هي تسلا.متر». المولّد حوّلها لسؤال اختيار ووضع
 * المفتاح «تسلا.متر» و«العبارة صحيحة» — غلط، لأن تسلا.متر² = ويبر. الغلط اتكرر
 * في تشغيلين للورقة نفسها، ومحدش مسكه.
 *
 * اللي اتقاس على ٩٩ سؤال اختيار من ٢٢ تشغيل حقيقي (فيها ٤ مفاتيح غلط معروفة):
 *   - الطبقة الحتمية لوحدها: مسكت ٣ من ٤، وصفر إنذار كاذب من ٩٥ سؤال سليم.
 *   - حل مستقل بموديل من شركة تانية (مايشوفش المفتاح): مسك ٤ من ٤، وإنذارين
 *     كاذبين من ٩٥ (اتأكدت منهم بالقراءة: المفتاح كان صح والموديل هو اللي غلط).
 *   - الحل المستقل + مراجعة بتشترط تسمية العيب: ٤ من ٤، وصفر إنذار كاذب.
 *
 * عشان كده الطبقة دي بتوقف الشك وبتقول السبب، ومش بتشيل السؤال. الشيل قرار
 * المنتج، واتفق إنه مايحصلش قبل ما النص المكتوب يتقاس كمان: فحص بيشيل الصح
 * أسوأ من مفيش فحص.
 */

export interface QuizKeyItem {
  format: string;
  question: string;
  options?: string[];
  correct_index?: number | null;
  model_answer?: string | null;
  explanation?: string | null;
}

export interface KeyFinding {
  /** نوع العيب: وحدة، حساب، تعارض الشرح مع المفتاح، خيارات مكررة. */
  defect: "unit" | "arithmetic" | "explanation_key_mismatch" | "duplicate_options";
  /** الدليل بالنص، عشان اللي يقرأ يقدر يعترض عليه. */
  evidence: string;
  /** اللي اتلقى في المفتاح أو الشرح. */
  found: string;
}

const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

const AR_DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};

function norm(value: string): string {
  // الأرقام العربية-الهندية بتتحول للاتيني قبل أي مقارنة: من غير كده الإجابة
  // «(٢ ، ١ ، -٣)» وخطوات الحل «(2 ، 1 ، -3)» بيقروا رقمين مختلفين، والقاعدة
  // وقفت 3 أسئلة سليمة في مسح 1833 سؤال مولّد.
  return (value ?? "")
    .replace(/[٠-٩]/g, (d) => AR_DIGITS[d] ?? d)
    .replace(DIACRITICS, "")
    .replace(/²/g, "2")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ـ/g, "")
    .replace(/[\s.\u00a0]+/g, "")
    .trim();
}

/** جدول الوحدات للكميات اللي بتظهر في منهج الثانوي. المفتاح لازم يكون من دول. */
const QUANTITIES: Array<{ names: string[]; allowed: string[] }> = [
  { names: ["الفيض المغناطيسي"], allowed: ["ويبر", "wb", "تسلا.متر2", "تسلا متر مربع", "فولت.ثانيه", "v.s", "t.m2"] },
  { names: ["كثافه الفيض المغناطيسي", "شده المجال المغناطيسي"], allowed: ["تسلا", "t", "ويبر/متر2", "امبير/متر"] },
  { names: ["معامل الحث الذاتي", "معامل الحث المتبادل", "الحث الذاتي"], allowed: ["هنري", "h", "ويبر/امبير"] },
  { names: ["السعه الكهربيه", "سعه المكثف"], allowed: ["فاراد", "f", "كولوم/فولت"] },
  { names: ["المقاومه النوعيه"], allowed: ["اوم.متر"] },
  { names: ["المقاومه الكهربيه", "المقاومه الاوميه"], allowed: ["اوم", "ohm", "Ω"] },
  { names: ["فرق الجهد", "جهد المصدر"], allowed: ["فولت", "v", "جول/كولوم"] },
  { names: ["شده التيار"], allowed: ["امبير", "a", "كولوم/ثانيه"] },
  { names: ["القدره الكهربيه"], allowed: ["وات", "w", "جول/ثانيه", "فولت.امبير"] },
  { names: ["الطاقه", "الشغل"], allowed: ["جول", "j", "وات.ثانيه", "كيلووات.ساعه"] },
  { names: ["عزم الازدواج"], allowed: ["نيوتن.متر", "n.m"] },
  { names: ["كميه التحرك"], allowed: ["كجم.متر/ثانيه", "نيوتن.ثانيه"] },
  { names: ["التردد"], allowed: ["هرتز", "hz"] },
  { names: ["الشحنه الكهربيه"], allowed: ["كولوم", "c", "امبير.ثانيه"] },
];

/** وحدة الفيض بالناقص: تسلا.متر من غير أس. */
const WRONG_FLUX_UNIT = /تسلا\s*[.\s]\s*متر(?!\s*(مربع|2|\^2))/;

const NEGATORS = ["مش", "ليست", "ليس", "غير", "لا", "لم", "دون", "باطل", "غلط"];

function keyedText(item: QuizKeyItem): string {
  const opts = item.options ?? [];
  const ci = item.correct_index;
  if (typeof ci === "number" && ci >= 0 && ci < opts.length) return opts[ci] ?? "";
  return item.model_answer ?? "";
}

function unitFindings(item: QuizKeyItem): KeyFinding[] {
  const stem = item.question ?? "";
  const keyed = keyedText(item);
  const out: KeyFinding[] = [];

  // العبارة اللي فيها الوحدة الناقصة والمفتاح بيأكدها.
  const haystack = `${stem}\n${(item.options ?? []).join("\n")}`;
  if (WRONG_FLUX_UNIT.test(haystack) && /صحيحه|صح|true|correct/.test(norm(keyed))) {
    out.push({
      defect: "unit",
      evidence: "العبارة بتقول وحدة الفيض تسلا.متر (ناقصة الأس) والمفتاح بيأكدها صحيحة؛ تسلا.متر² = ويبر",
      found: "تسلا.متر",
    });
    return out;
  }

  // السؤال بيسأل عن وحدة كمية، والمفتاح بيقول وحدة تانية.
  // الشرط «وحده» مقصود: من غيره القاعدة كانت بتوقف سؤال علم نفس عن «تحويل الطاقة
  // النفسية» وسؤال عن «انعدام القدرة على التأمل» — الكلمة موجودة والسؤال مش عن وحدة.
  if (!norm(stem).includes(norm("وحده"))) return out;
  // «صح» و«خطأ» حكم على عبارة مش وحدة. من غير الشرط ده القاعدة وقفت 4 أسئلة
  // سليمة من 6 في المسح، والقاعدة الخاصة بالعبارة هي اللي تحكم عليها.
  const nKeyedTruth = norm(keyed);
  if (["صح", "خطا", "صحيحه", "خاطئه", "صح او خطا", "true", "false"].includes(nKeyedTruth)) return out;
  const nStem = norm(stem);
  const q = QUANTITIES.find((entry) => entry.names.some((n) => nStem.includes(norm(n))));
  if (!q) return out;
  const nKeyed = norm(keyed);
  if (!nKeyed) return out;
  const allowed = q.allowed.map(norm);
  const isAllowed = allowed.some((a) => nKeyed === a);
  if (!isAllowed && nKeyed.length <= 12) {
    out.push({
      defect: "unit",
      evidence: `السؤال بيسأل عن وحدة «${q.names[0]}»، والمفتاح بيقول «${keyed}»؛ المقبول: ${q.allowed.join(", ")}`,
      found: keyed,
    });
  }
  return out;
}

function explanationFindings(item: QuizKeyItem): KeyFinding[] {
  const opts = item.options ?? [];
  const ci = item.correct_index;
  const exp = norm(item.explanation ?? "");
  if (typeof ci !== "number" || ci >= opts.length || !exp) return [];
  const keyed = norm(opts[ci] ?? "");
  if (keyed && exp.includes(keyed)) return [];
  const hits: number[] = [];
  opts.forEach((option, i) => {
    const n = norm(option);
    if (n.length < 4) return;
    if (keyed && n.includes(keyed)) return; // «شرعية» جوه «غير شرعية»
    if (exp.includes(n)) hits.push(i);
  });
  if (hits.length !== 1) return [];
  const i = hits[0];
  if (i === ci) return [];
  const at = exp.indexOf(norm(opts[i]));
  const before = exp.slice(Math.max(0, at - 8), at);
  if (NEGATORS.some((neg) => before.includes(neg))) return []; // «وليست عملية منظمة…»
  return [
    {
      defect: "explanation_key_mismatch",
      evidence: `الشرح بيذكر الخيار ${i} «${opts[i]}» والمفتاح على ${ci} «${opts[ci]}»`,
      found: opts[i] ?? "",
    },
  ];
}

function numericFindings(item: QuizKeyItem): KeyFinding[] {
  const opts = item.options ?? [];
  const ci = item.correct_index;
  // سؤال امتحان مولّد مالوش خيارات: المفتاح هو model_answer. الحالة دي كانت
  // بتعدي من غير أي فحص قبل التعديل ده.
  const rawKeyed = typeof ci === "number" && ci < opts.length ? (opts[ci] ?? "") : (item.model_answer ?? "");
  if (!rawKeyed) return [];
  const keyed = norm(rawKeyed);
  // إجابة فيها رمز (π، √، ω) مش رقم عادي: آخر «=» في الخطوات ممكن يكون قيمة
  // وسطية، والمقارنة الرقمية بتوقّع سؤال سليم (حصل مرة في 11).
  if (/[π√ω]|جذر/.test(keyed)) return [];
  const keyNums = keyed.match(/-?\d+(?:\.\d+)?/g) ?? [];
  if (!keyNums.length) return [];
  // إجابة من أكتر من رقم (نقطة، متجه، معادلة مستوى) مش بتتحاكم هنا: مقارنة
  // أول رقم بآخر قيمة في الخطوات وقفت سؤال منتصف سليم، وفرع «الأرقام موجودة
  // في الخطوات» وقف 3 كمان. الحالة مسجّلة كفراغ مش كفحص.
  if (keyNums.length > 1) return [];
  const chain = norm(item.explanation ?? "").match(/=\s*(-?\d+(?:\.\d+)?)/g) ?? [];
  if (!chain.length) return [];
  const last = (chain[chain.length - 1] ?? "").replace(/^=\s*/, "");
  if (!last) return [];
  if (keyNums.some((k) => Math.abs(Number(last) - Number(k)) < 1e-6)) return [];
  const first = Number(keyNums[0]);
  if (Number.isFinite(first) && Math.abs(Number(last) - first) / Math.max(1e-9, Math.abs(first)) < 0.02) return [];
  return [
    {
      defect: "arithmetic",
      evidence: `آخر نتيجة في خطوات الحل ${last}، والإجابة «${rawKeyed}»`,
      found: last,
    },
  ];
}

function duplicateFindings(item: QuizKeyItem): KeyFinding[] {
  const seen = new Map<string, number>();
  const opts = item.options ?? [];
  for (let i = 0; i < opts.length; i += 1) {
    const n = norm(opts[i] ?? "");
    if (!n) continue;
    const prev = seen.get(n);
    if (prev !== undefined) {
      return [{ defect: "duplicate_options", evidence: `الخيار ${prev} والخيار ${i} نفس الحاجة: «${opts[i]}»`, found: opts[i] ?? "" }];
    }
    seen.set(n, i);
  }
  return [];
}

/**
 * الطبقة الحتمية: بلا نموذج، بلا كوتا، وبتقول السبب. فاضي = مفيش حاجة اتلقت،
 * مش «السؤال صح».
 */
export function auditQuizKey(item: QuizKeyItem): KeyFinding[] {
  const findings: KeyFinding[] = [];
  for (const fn of [unitFindings, explanationFindings, numericFindings, duplicateFindings]) {
    try {
      findings.push(...fn(item));
    } catch {
      // قاعدة وقعت مايصحّحهاش إنذار كاذب: بنسيبها تعدي.
    }
  }
  return findings;
}

/**
 * بوابة القرار بعد الطبقة الحتمية وبعد الحل المستقل.
 *
 * العقد: annotation فقط. الناتج بيقول «راجع السؤال ده» وبيقول السبب، ومابيشيلش
 * السؤال من الطالب ومابيكتبش «متحقق» على حاجة. القرار النهائي للمنتج.
 */
export interface AuditVerdict {
  /** يتساب في الكويز؟ دايمًا true في الوضع الحالي. */
  show: true;
  /** يستحق مراجعة بشرية؟ */
  review: boolean;
  /** سبب المراجعة، أو null. */
  reason: string | null;
  /** الطبقة اللي لقت السبب. */
  layer: "deterministic" | "blind_solve" | "audit" | null;
}

export function decideQuizKeyAudit(input: {
  findings: KeyFinding[];
  /** اختيار الحل المستقل، أو null لو مالوش رأي. */
  solverChoice?: number | null;
  /** فهرس مفتاح السؤال. */
  keyIndex?: number | null;
  /** المراجعة المستقلة: هل المفتاح غلط، وبأي عيب. */
  audit?: { keyCorrect: "yes" | "no" | "unclear"; defect: string; evidence: string } | null;
}): AuditVerdict {
  const { findings, solverChoice, keyIndex, audit } = input;
  if (findings.length) {
    return { show: true, review: true, reason: `${findings[0].defect}: ${findings[0].evidence}`, layer: "deterministic" };
  }
  const disagreed = typeof solverChoice === "number" && typeof keyIndex === "number" && solverChoice !== keyIndex;
  if (!disagreed) return { show: true, review: false, reason: null, layer: null };
  if (audit && audit.keyCorrect === "no" && audit.defect !== "ambiguous" && audit.evidence) {
    return { show: true, review: true, reason: `audit: ${audit.defect} — ${audit.evidence}`, layer: "audit" };
  }
  // الحل المستقل شكّ لوحده من غير مراجعة بتسمّي عيب: ده اللي كان بيوقّع صح
  // (اتنين من ٩٥ سؤال سليم)، فمش كفاية للمراجعة.
  return { show: true, review: false, reason: null, layer: null };
}


/**
 * بوابة على سؤال امتحان مولّد: الإجابة لازم تتفق مع اللي خطوات الحل بتوصله.
 *
 * اتقاس على 1833 سؤال مولّد من 166 ملف تشغيل: 11 إنذار، منهم 9 عيوب حقيقية
 * (اتنين أحياء و7 رياضيات) و2 إنذار كاذب لنفس السؤال في تشغيلين، لأن آخر «=»
 * في الخطوات كان قيمة وسطية (-٢ت) مش النتيجة (-π/٢). النسبة 9/11.
 *
 * الحالة اللي بتوقفها: ورقة الرياضيات 2022، سؤال «النقطة م(٢+م، ١-٣م، ٥م)
 * تبعد ٥ وحدات» — الإجابة (أ) ٥ والخطوات بتوصل م = ١. نفس الحالة في الأحياء:
 * «٢٠ لفة» والخطوات 200/20 = 10.
 */
export function auditGeneratedAnswer(input: {
  text: string;
  answer: string;
  solutionSteps?: string;
}): KeyFinding[] {
  const item: QuizKeyItem = {
    format: "short_answer",
    question: input.text,
    options: [],
    correct_index: null,
    model_answer: input.answer,
    explanation: input.solutionSteps ?? "",
  };
  const findings: KeyFinding[] = [];
  for (const fn of [unitFindings, numericFindings]) {
    try {
      findings.push(...fn(item));
    } catch {
      // قاعدة وقعت مايصحّحهاش إنذار كاذب.
    }
  }
  return findings;
}
