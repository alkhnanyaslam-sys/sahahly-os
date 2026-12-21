/**
 * فحص حسابي لنماذج الامتحانات المولَّدة.
 *
 * الفكرة: كل سؤال بيجي من الموديل ومعه خطوات حل مكتوبة. بدل ما نراجعها بالعين،
 * بنقرا الأرقام من الخطوات نفسها ونحل المعادلات، ونقارن الناتج اللي الخطوات
 * بتوصله بالإجابة المكتوبة. لو الاتنين مش متطابقين، السؤال بيترجع للموديل تاني،
 * ولو فضل غلط بيتعلّم إنه محتاج مراجعة وما بيتطبعش.
 *
 * الفحص ده متحفظ بطبيعته: أي معادلة مش قادرين نحلها (أكثر من مجهول، أو أس، أو
 * رموز مش مفهومة) بتتعلّم "مش متحقق" وما بتتحسبش غلط. يعني السؤال ما بيترفضش
 * إلا لما الحساب نفسه يتناقض.
 */

export type CheckStatus = "ok" | "mismatch" | "unchecked" | "conceptual";

/**
 * حالة السؤال كما تظهر للمدرس. «verified» مش من الفحص الحسابي: معناها إن
 * فاحصًا مستقلًا (exam-verifier) حل السؤال من نفسه وطابق الإجابة المطبوعة.
 * بتتضاف هنا عشان التعريف يبقى واحد في المشروع، مش نسخة في كل ملف.
 */
export type ExamQuestionStatus =
  | "ok"
  | "verified"
  | "unchecked"
  | "needs_review"
  | "conceptual";

export interface QuestionCheck {
  status: CheckStatus;
  /** سبب مختصر بالعربي يظهر للمدرس. */
  note: string;
  /** القيم اللي الخطوات وصلت لها. */
  solved: Record<string, number>;
  /**
   * أثر: السؤال عدّى بأي مسار. لما حد يشتكي من سؤال مطبوع، ده اللي بيرجّعك
   * للصف بدل ما تخمّن. بيتحفظ مع السؤال في verification_note وبيتكتب في
   * exam_check_log. مش نص بيظهر للمدرس.
   */
  trace?: string;
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/**
 * كلمات الاتجاه في الإجابة، وإشارتها في الخطوات.
 *
 * الكتاب بيكتب الاتجاه بالكلام: «20 مترًا غربًا» يعني -20 لو الشرق موجب.
 * من غير الجدول ده، سؤال الإزاحة الصح كان بيتقرا تناقض: الخطوات بتوصل لـ -20
 * والإجابة بتقول 20، فيتحجب. القاعدة مش «اتجاهل الإشارة» — بنقرا الكلمة
 * ونحوّلها، ولو إشارتها مش إشارة اللي الخطوات وصلتله يبقى تناقض فعلاً.
 * ورقم مالوش كلمة اتجاه قريبة منه: الإشارة إلزامية زي ما كانت.
 */
const DIRECTION_SIGNS: Array<[string, 1 | -1]> = [
  ["شمال", 1],
  ["يمين", 1],
  ["فوق", 1],
  ["شرق", 1],
  ["جنوب", -1],
  ["غرب", -1],
  ["يسار", -1],
  ["تحت", -1],
];

/** وحدات القياس اللي بتتكتب في الخطوات، بتتشال قبل الحساب. */
const UNIT_PATTERNS: RegExp[] = [
  /م\/ث\s*\^?\s*[²2]/g,
  /م\/ث/g,
  /متر\s*\/\s*ث\s*\^?\s*[²2]/g,
  /متر\s*\/\s*ث/g,
  /مترًا|مترا|متر/g,
  /ثوانٍ|ثوان|ثانية|ثانيه/g,
  /درجة|درجات/g,
  /سم/g,
  // الكهرباء: من غيرها كل سؤال في التيار المتردد كان بيقع «مش متحقق»
  // والمدرس بيقراها إن أسئلته هي الغلط.
  // الرموز اللاتينية بتتشال بس لما تيجي بعد رقم أو قوس مقفول، عشان الحرف
  // اللي بيبقى متغير في المعادلة (V أو C) ما يتمسحش.
  /\d\s*(?:µF|μF|uF|mF|nF|pF|kΩ|MΩ|Ω|Hz|kHz|MHz|V|A|mA|W|kW|J|kJ|C|T|Wb|F)(?![A-Za-z])/g,
  /ميكرو\s*فاراد|ميكروفاراد/g,
  /مللي\s*فاراد|ملليفاراد/g,
  /فاراد/g,
  /كيلو\s*هرتز|كيلوهرتز/g,
  /هرتز/g,
  /كيلو\s*أوم|كيلوأوم|كيلو\s*اوم|كيلواوم/g,
  /أوم|اوم/g,
  /فولت/g,
  /أمبير|امبير/g,
  /واط/g,
  /جول/g,
  /كولوم/g,
];

/** رموز عربية بنستخدمها للمتغيرات: ع (سرعة)، ج (عجلة)، ن (زمن)، ف (إزاحة). */
/**
 * رموز الكتب المصرية. الميكانيكا بتستخدم ع/ج/ن/ف، والكهربية بتستخدم
 * س (سعة)، ر (مقاومة)، ز (معاوقة)، ت (تيار)، جـ (جهد)، ك، ل، ح، ص.
 * القائمة كانت ميكانيكا بس، فكل أسئلة الكهربية كانت بترجع «مش متحقق»
 * لأن الفاحص مش عارف «س» ولا «ز» ولا «ت» من الأصل.
 */
const ARABIC_VARS = [
  "ع0", "ع", "ج", "جـ", "ن", "ف",
  "س", "ر", "ز", "ت", "ك", "ل", "ح", "ص", "هـ", "ط",
];

function normalizeLine(line: string): string {
  let out = line
    .replace(/[×✕·]/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[²]/g, "^2")
    .replace(/[³]/g, "^3")
    .replace(/٫/g, ".")
    .replace(/،/g, " ");

  for (const pattern of UNIT_PATTERNS) {
    out = out.replace(pattern, (match) => (/^[0-9]/.test(match) ? match[0] : " "));
  }

  return out.replace(/\s+/g, " ").trim();
}

type Token =
  | { type: "num"; value: number }
  | { type: "var"; name: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "root" };

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < input.length && /[0-9.]/.test(input[j])) j += 1;
      const value = Number(input.slice(i, j));
      if (!Number.isFinite(value)) return null;
      tokens.push({ type: "num", value });
      i = j;
      continue;
    }

    // الجذر التربيعي: «جذر(100)» أو «√100». لازم يتشال قبل قراءة الحروف
    // كمتغيرات، لأن «ج» رمز عجلة في الفيزياء، فـ«جذر» كانت بتتقري ج + ذ
    // والذ مش رمز معروف، فيفشل السطر كله. النتيجة: سؤال المحصلة القياسي في
    // الفيزياء المصرية كان بيتوقف لأن 10 محسوبة بـ√ مش موجودة في الخطوات.
    if (input.startsWith("جذر", i) || ch === "√") {
      tokens.push({ type: "root" });
      i += input.startsWith("جذر", i) ? 3 : 1;
      continue;
    }

    // متغير عربي، وممكن يكون متبوع بصفر صغير للسرعة الابتدائية: ع0
    if (/[\u0621-\u064A]/.test(ch)) {
      const two = input.slice(i, i + 2);
      const name = ARABIC_VARS.includes(two) ? two : ch;
      if (!ARABIC_VARS.includes(name)) return null;
      tokens.push({ type: "var", name });
      i += name.length;
      continue;
    }

    // متغير لاتيني، وممكن يكون معاه شرطة سفلية: v_f, v_i
    if (/[a-zA-Z]/.test(ch)) {
      let j = i + 1;
      if (input[j] === "_" && /[a-zA-Z]/.test(input[j + 1] ?? "")) j += 2;
      tokens.push({ type: "var", name: input.slice(i, j) });
      i = j;
      continue;
    }

    if ("+-*/^".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }

    if (ch === "=") {
      tokens.push({ type: "op", value: "=" });
      i += 1;
      continue;
    }

    return null;
  }

  return tokens;
}

/** كثيرة حدود من الدرجة الأولى في متغير واحد: a * x + b */
interface Linear {
  a: number;
  b: number;
  varName: string | null;
}

function linear(constant: number): Linear {
  return { a: 0, b: constant, varName: null };
}

function add(left: Linear, right: Linear, sign: number): Linear | null {
  if (left.varName && right.varName && left.varName !== right.varName) return null;
  return {
    a: left.a + sign * right.a,
    b: left.b + sign * right.b,
    varName: left.varName ?? right.varName,
  };
}

function multiply(left: Linear, right: Linear): Linear | null {
  // ضرب فيه مجهول في الطرفين مش خطي، فبنرفضه بدل ما نحسبه غلط.
  if (left.varName && right.varName) return null;
  if (left.varName) return { a: left.a * right.b, b: left.b * right.b, varName: left.varName };
  if (right.varName) return { a: right.a * left.b, b: right.b * left.b, varName: right.varName };
  return linear(left.b * right.b);
}

function divide(left: Linear, right: Linear): Linear | null {
  if (right.varName) return null;
  if (Math.abs(right.b) < 1e-12) return null;
  return { a: left.a / right.b, b: left.b / right.b, varName: left.varName };
}

function power(base: Linear, exponent: Linear): Linear | null {
  if (exponent.varName) return null;
  if (base.varName) {
    // الأس المرفوع لمتغير: بنقبل الأس 1 بس، والباقي مش خطي.
    if (Math.abs(exponent.b - 1) < 1e-12) return base;
    return null;
  }
  return linear(Math.pow(base.b, exponent.b));
}

class Parser {
  private index = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): Linear | null {
    const value = this.expression();
    if (!value || this.index !== this.tokens.length) return null;
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private expression(): Linear | null {
    let left = this.term();
    if (!left) return null;

    while (true) {
      const token = this.peek();
      if (token?.type === "op" && (token.value === "+" || token.value === "-")) {
        this.index += 1;
        const right = this.term();
        if (!right) return null;
        left = add(left, right, token.value === "+" ? 1 : -1);
        if (!left) return null;
        continue;
      }
      return left;
    }
  }

  private term(): Linear | null {
    let left = this.unary();
    if (!left) return null;

    while (true) {
      const token = this.peek();

      if (token?.type === "op" && (token.value === "*" || token.value === "/")) {
        this.index += 1;
        const right = this.unary();
        if (!right) return null;
        left = token.value === "*" ? multiply(left, right) : divide(left, right);
        if (!left) return null;
        continue;
      }

      // ضرب ضمني: 2(3) و2ع و)ن
      const next = token;
      const startsValue =
        next?.type === "num" || next?.type === "var" || next?.type === "lparen";
      if (startsValue) {
        const right = this.unary();
        if (!right) return null;
        left = multiply(left, right);
        if (!left) return null;
        continue;
      }

      return left;
    }
  }

  private unary(): Linear | null {
    const token = this.peek();
    if (token?.type === "op" && (token.value === "-" || token.value === "+")) {
      this.index += 1;
      const value = this.unary();
      if (!value) return null;
      return token.value === "-" ? { ...value, a: -value.a, b: -value.b } : value;
    }
    return this.power();
  }

  private power(): Linear | null {
    const base = this.primary();
    if (!base) return null;

    const token = this.peek();
    if (token?.type === "op" && token.value === "^") {
      this.index += 1;
      const exponent = this.unary();
      if (!exponent) return null;
      return power(base, exponent);
    }

    return base;
  }

  private primary(): Linear | null {
    const token = this.peek();
    if (!token) return null;

    if (token.type === "num") {
      this.index += 1;
      return linear(token.value);
    }

    if (token.type === "var") {
      this.index += 1;
      return { a: 1, b: 0, varName: token.name };
    }

    if (token.type === "lparen") {
      this.index += 1;
      const value = this.expression();
      if (!value) return null;
      const closing = this.peek();
      if (closing?.type !== "rparen") return null;
      this.index += 1;
      return value;
    }

    // جذر(س): بنحسب الجذر لقيمة عددية بس. لو اللي جوه فيه متغير أو سالب،
    // بنرجّع null — «مش عارفين» مش «تناقض»: السؤال بيعدّي للفحص المستقل بدل
    // ما يتوقف لأن الفحص الحسابي مش قادر يقراه.
    if (token.type === "root") {
      this.index += 1;
      const operand = this.primary();
      if (!operand || operand.varName) return null;
      if (operand.b < 0) return null;
      return linear(Math.sqrt(operand.b));
    }

    return null;
  }
}

function parseSide(text: string): Linear | null {
  const tokens = tokenize(text);
  if (!tokens || tokens.length === 0) return null;
  return new Parser(tokens).parse();
}

/**
 * الوحدة بتتكتب بالكلام جانب الرقم مش ملزوقة فيه: «1.53 ميكروفاراد» في حين
 * إن الحساب بيطلع 1.53e-6 فاراد. الفحص كان بيعتبر ده تناقض ويستبعد سؤالًا
 * صحته سليمة. بنقبل نفس القيمة لو اختلفت بأس عشري من مضاعفات الألف بس
 * (ميكرو، ملي، كيلو، ميجا)، وبنرفض أي فرق تاني.
 */
function nearlyWithPrefix(a: number, b: number, written = false): boolean {
  const same = written ? nearlyWritten : nearly;
  if (same(a, b)) return true;
  if (a === 0 || b === 0) return false;
  for (const power of [1e-9, 1e-6, 1e-3, 1e-2, 1e2, 1e3, 1e6, 1e9]) {
    if (same(a * power, b) || same(a / power, b)) return true;
  }
  return false;
}

/**
 * فرق التقريب المسموح بين قيمة محسوبة وقيمة مكتوبة في الورقة.
 *
 * الكتاب بيكتب ظا(هـ) = 8/6 = 1.33، وπ = 3.14، وg = 9.8 — وكلها تقريب مش خطأ،
 * وكان الفحص بيعتبرها تناقض فيوقف سؤالًا سليمًا (صفحة كاملة فضلت فاضية على
 * صورة صعبة). النطاق 0.5% بيمرّر التقريب وبيمسك الخطأ الحقيقي (1.83 مقابل
 * 1.99 فرق 8%).
 *
 * الهويات بين أعداد صحيحة (10³ = 1000) بتفضل على المقارنة الدقيقة: 995 مش
 * تقريب لـ1000، هي رقم غلط. النطاق للكتابة العشرية اللي جاية من الورقة.
 */
const ROUNDING_TOLERANCE = 0.005;

function nearlyWritten(a: number, b: number): boolean {
  if (nearly(a, b)) return true;
  const bothIntegers = Number.isInteger(a) && Number.isInteger(b);
  if (bothIntegers) return false;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(a - b) <= ROUNDING_TOLERANCE * scale;
}

function nearly(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
}

/**
 * يحل معادلة واحدة (أو سلسلة متساويات زي «ع = 0 + 3 × 4 = 12») ويحدّث القيم
 * اللي اتوصلنا لها. بيرجّع رسالة خطأ لو فيه تناقض.
 */
function solveLine(
  line: string,
  values: Map<string, number>,
  /**
   * سؤال فيه أكتر من مطلوب — (1) و(2) — بيدّي لكل مطلوب قيمته. لو القيمة
   * اتغيّرت في مطلوب تاني، ده مش تناقض. من غير ده، الفحص بيستبعد سؤالًا
   * صحيحًا زي «سعة المكثف (1) ... (2) ...» لأن 1.53 و2.65 هما الإجابتين.
   */
  allowReassign = false,
  /**
   * القيم اللي الخطوات وصلتلها من غير متغير. «المسافة المقطوعة = 50 + 30»
   * طرفها الشمال كلام عربي، فالسطر كله كان بيتشال والنتيجة (80) تضيع، والسؤال
   * يتحوّل للموديل بدل ما الفحص يحسبه.
   */
  reached?: Set<number>
): { ok: boolean; note?: string; parsed?: boolean; constant?: boolean } {
  const parts = line
    .split("=")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return { ok: true };

  const sides = parts.map((part) => parseSide(part));
  // طرف مش مفهوم (جذر فيه متغير، رمز غريب) = «مش عارفين» مش «تناقض».
  const parsed = sides.every((side) => side !== null);

  // سلسلة زي «ع = 0 + 4(3) = 12»: الرقم الأخير هو القيمة، والأطراف الوسطى
  // خطوات حساب مش تعريفات. من غير القاعدة دي، الطرف الوسطي اللي فيه نفس
  // المتغير بيتفسّر كتعريف تاني ويطلع تناقض وهمي ويستبعد السؤال.
  if (sides.length >= 3) {
    const head = sides[0];
    if (head?.varName && Math.abs(head.a - 1) < 1e-12 && Math.abs(head.b) < 1e-12) {
      const numeric = [...sides].reverse().find((side) => side && !side.varName);
      if (numeric) {
        const known = values.get(head.varName);
        if (known !== undefined && !nearlyWithPrefix(known, numeric.b, true) && !allowReassign && parsed) {
          return {
            ok: false,
            note: `«${head.varName}» طلع ${formatNumber(known)} في سطر، و${formatNumber(numeric.b)} في سطر تاني`,
          };
        }
        values.set(head.varName, numeric.b);
        return { ok: true, note: "solved", parsed };
      }
    }
  }

  let solvedAny = false;
  let recordedConstant = false;

  for (let index = 0; index + 1 < sides.length; index += 1) {
    const left = sides[index];
    const right = sides[index + 1];
    if (!left || !right) {
      // طرف فيه كلام مش تعبير: التاني لو ثابت، قيمته اتوصلت لها فعلاً.
      const constant = left && !left.varName ? left : right && !right.varName ? right : null;
      if (constant) {
        reached?.add(constant.b);
        recordedConstant = true;
      }
      continue;
    }
    if (left.varName && right.varName && left.varName !== right.varName) continue;
    // نفس المتغير على الطرفين = متطابقة، مش تعريف. حلّها بيدي قيمة وهمية.
    if (left.varName && right.varName && left.varName === right.varName) continue;

    const diff = add(left, right, -1);
    if (!diff) continue;

    if (!diff.varName) {
      if (!nearly(diff.b, 0)) {
        // طرفين ثابتين: الفرق ممكن يكون الوحدة (ميكرو/ملي) مش حساب غلط.
        const bothConstant = !left.varName && !right.varName;
        if (!(bothConstant && nearlyWithPrefix(left.b, right.b, true))) {
          return { ok: false, note: `الحساب مش مظبوط: ${line}` };
        }
      }
      reached?.add(left.b);
      recordedConstant = true;
      solvedAny = true;
      continue;
    }

    if (Math.abs(diff.a) < 1e-12) continue;

    const value = -diff.b / diff.a;
    const known = values.get(diff.varName);

    if (known !== undefined && !nearlyWithPrefix(known, value, true) && !allowReassign) {
      return {
        ok: false,
        note: `«${diff.varName}» طلع ${formatNumber(known)} في سطر، و${formatNumber(value)} في سطر تاني`,
      };
    }

    values.set(diff.varName, value);
    solvedAny = true;
  }

  // سلسلة زي «ع = ع0 + ج ن = 0 + 2 × 6 = 12»: الجزء الأول متغير لوحده والطرف
  // الأخير رقم صافي، فالرقم ده هو قيمة المتغير. من غير ده الفحص بيرجع «مش
  // متحقق» لسؤال بسيط زي v = 0 + 2 × 6 = 12، وهو عيب في الفحص مش في السؤال.
  const head = sides[0];
  if (head && head.varName && Math.abs(head.a - 1) < 1e-12 && Math.abs(head.b) < 1e-12) {
    const known = values.get(head.varName);
    if (known === undefined) {
      const numeric = [...sides].reverse().find((side) => side && !side.varName);
      if (numeric) {
        values.set(head.varName, numeric.b);
        solvedAny = true;
      }
    }
  }

  return {
    ok: true,
    note: solvedAny || recordedConstant ? "solved" : undefined,
    parsed,
    ...(recordedConstant ? { constant: true } : {}),
  };
}

function formatNumber(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
}

function numberMatchesIn(text: string): Array<{ value: number; index: number }> {
  const normalized = text.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
  const found: Array<{ value: number; index: number }> = [];
  const pattern = /-?\d+(?:\.\d+)?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(normalized)) !== null) {
    const value = Number(match[0]);
    if (Number.isFinite(value)) found.push({ value, index: match.index });
  }
  return found;
}

function numbersIn(text: string): number[] {
  return numberMatchesIn(text).map((entry) => entry.value);
}

/**
 * إشارة أقرب كلمة اتجاه لرقم في الإجابة. الرقم بيلاقي كلمته بعد ما يتكتب
 * («20 مترًا غربًا»)، ولو مفيش كلمة بعده في 40 حرف بنبص اللي قبله.
 */
function directionSignNear(text: string, index: number): 1 | -1 | null {
  const after = text.slice(index, index + 40);
  let best: { distance: number; sign: 1 | -1 } | null = null;
  for (const [word, sign] of DIRECTION_SIGNS) {
    const at = after.indexOf(word);
    if (at >= 0 && (!best || at < best.distance)) best = { distance: at, sign };
  }
  if (best) return best.sign;

  const before = text.slice(Math.max(0, index - 40), index);
  for (const [word, sign] of DIRECTION_SIGNS) {
    const at = before.lastIndexOf(word);
    if (at >= 0 && (!best || before.length - at < best.distance)) {
      best = { distance: before.length - at, sign };
    }
  }
  return best ? best.sign : null;
}

export interface QuestionLike {
  number: number;
  text: string;
  marks: number;
  answer: string;
  solution_steps: string;
}

/**
 * يفحص سؤال واحد: بيحل كل سطر في خطوات الحل، وبيتأكد إن قيم الإجابة موجودة في
 * النواتج اللي الخطوات وصلت لها.
 */
export function checkQuestion(question: QuestionLike): QuestionCheck {
  // سؤال شرح/رسم مفيهوش أرقام يتفحص: مش عيب فيه، ومينفعش يتعلّم كإنه مشكوك فيه.
  if (numbersIn(question.text).length === 0 && numbersIn(question.answer).length === 0) {
    return { status: "conceptual", note: "", solved: {} };
  }

  const multiPart =
    /\(\s*[1١]\s*\)/.test(question.text) && /\(\s*[2٢]\s*\)/.test(question.text);

  const values = new Map<string, number>();
  const reached = new Set<number>();
  const lines = question.solution_steps
    // الموديل ساعات بيجمع كل الخطوات في سطر واحد مفصولة بنقطة.
    .split(/\r?\n|\.\s+/)
    .map((line) => normalizeLine(line))
    .filter((line) => line.includes("="));

  let parsedAny = false;
  let unparsedLines = 0;
  let recordedConstantLines = 0;

  // كل قيمة وصلتلها الخطوات، مش آخر قيمة بس: في سؤال متعدد المطالب القيمة
  // بتتغيّر من مطلوب لمطلوب، والاتنين إجابات صح.
  const seenValues = new Set<number>();

  for (const line of lines) {
    const result = solveLine(line, values, multiPart, reached);
    if (!result.ok) {
      return { status: "mismatch", note: result.note ?? "", solved: toObject(values) };
    }
    if (result.note === "solved") parsedAny = true;
    if (result.parsed === false) unparsedLines += 1;
    if (result.constant) recordedConstantLines += 1;
    for (const value of values.values()) seenValues.add(value);
  }
  for (const value of reached) seenValues.add(value);

  // أرقام المطالب نفسها — «(1)» و«(2)» — مش إجابات، فبتتشال قبل المقارنة.
  const answerText = question.answer.replace(/\(\s*[0-9٠-٩]+\s*\)/g, (mark) => " ".repeat(mark.length));
  const answerNumbers = numberMatchesIn(answerText);
  const answerValues = answerNumbers.map((entry) => entry.value);
  if (answerValues.length === 0) {
    // الإجابة نفسها نص/شرح: مفيش رقم يتقارن، فالسؤال شرح مش سؤال غلط.
    return { status: "conceptual", note: "", solved: toObject(values) };
  }

  if (values.size === 0 && reached.size === 0) {
    // الفحص الحسابي وقف: الإجابة فيها أرقام والخطوات مطلعتش قيمة تتقارن.
    // ده مش سبب يتطبع بيه «من غير فحص» — الطالب بيقراها «المنصة شافت السؤال
    // وماعرفتش تحكم عليه»، والحقيقة إن المسار الحسابي هو اللي مقدرش. فالسؤال
    // بيروح للفحص المستقل العادي زي أي سؤال مش حسابي، والحكم بيتحسب هناك.
    return {
      status: "conceptual",
      note: "الفحص الحسابي مقدرش يقرأ أرقام السؤال، فاتحوّل للفحص المستقل.",
      solved: {},
    };
  }

  const solvedValues = [...seenValues];

  // رقم في الإجابة مالوش قيمة مطابقة. لو جنبه كلمة اتجاه ومقداره موجود
  // والإشارة مخالفة، ده تناقض مؤكد مش سطر مش مقروء: «20 مترًا شرقًا» مقابل
  // -20 معناها الاتجاه نفسه غلط، والسؤال يتحجب بدل ما يروح للموديل.
  const contradictions: Array<{ value: number; sign: 1 | -1 }> = [];
  const byDirection: number[] = [];
  const missing = answerNumbers
    .filter(({ value, index }) => {
      if (solvedValues.some((solved) => nearlyWithPrefix(solved, value, true))) return false;
      const sign = directionSignNear(answerText, index);
      if (sign === null) return true;
      const magnitudeMatch = solvedValues.some((solved) =>
        nearlyWithPrefix(Math.abs(solved), Math.abs(value), true)
      );
      if (magnitudeMatch) {
        // المقدار موجود: القاعدة بتحكم على الكلمة، مش بتتجاهل الإشارة.
        const agrees = solvedValues.some(
          (solved) =>
            nearlyWithPrefix(Math.abs(solved), Math.abs(value), true) && Math.sign(solved) === sign
        );
        if (!agrees) contradictions.push({ value, sign });
        else byDirection.push(value);
        return false;
      }
      return true;
    })
    .map((entry) => entry.value);

  if (contradictions.length > 0) {
    const words = contradictions
      .map((item) => `${formatNumber(item.value)} ${item.sign > 0 ? "(موجب)" : "(سالب)"}`)
      .join(" و");
    return {
      status: "mismatch",
      note: `الاتجاه في الإجابة يخالف إشارة الحل: ${words}، والخطوات وصلت لـ ${solvedValues
        .map(formatNumber)
        .join(" و")}`,
      solved: toObject(values),
    };
  }

  // سؤال متعدد المطالب: كل رقم في الإجابة لازم يلاقي قيمته في الخطوات، بس
  // مش لازم كلهم يكونوا متساويين. الترتيب مش مضمون فبنقارن كمجموعة.

  if (missing.length > 0) {
    // سطر مش مفهوم معناه إن الفحص الحسابي مش شايف كل الأرقام، مش إن الإجابة
    // غلط. السؤال بيعدّي للفحص المستقل بدل ما يتوقف لأننا مش قادرين نقراه.
    if (unparsedLines > 0) {
      return {
        status: "conceptual",
        note: "فيه سطر في خطوات الحل مش مقروء حسابيًا، فاتحوّل للفحص المستقل.",
        solved: toObject(values),
      };
    }
    return {
      status: "mismatch",
      note: `الإجابة فيها ${missing.map(formatNumber).join(" و")} والخطوات وصلت لـ ${solvedValues
        .map(formatNumber)
        .join(" و")}`,
      solved: toObject(values),
    };
  }

  if (!parsedAny) {
    // نفس الحالة: أرقام موجودة والخطوات مش مفهومة. مش عيب في السؤال بالضرورة،
    // فمينفعش يتطبع كإنه غير قابل للفحص — بيتحوّل للفحص المستقل.
    return {
      status: "conceptual",
      note: "الفحص الحسابي مقدرش يقرأ خطوات الحل، فاتحوّل للفحص المستقل.",
      solved: toObject(values),
    };
  }

  const traceParts: string[] = [];
  if (byDirection.length > 0) traceParts.push(`اتطبع بقاعدة كلمة الاتجاه (${byDirection.map(formatNumber).join(" و")})`);
  if (recordedConstantLines > 0) traceParts.push("سطر عربي في خطوات الحل");
  // السؤال اللي البوابة بتقول عليه ok بيطبع من غير ما الفاحص المستقل يبص له،
  // فلازم ده يبقى مكتوب في الأثر مش مفهوم ضمنًا.
  traceParts.push("مفيش فاحص مستقل");
  return {
    status: "ok",
    note: "",
    solved: toObject(values),
    ...(traceParts.length > 0 ? { trace: traceParts.join(" · ") } : {}),
  };
}

function toObject(values: Map<string, number>): Record<string, number> {
  return Object.fromEntries(values);
}

/**
 * توحيد رموز الفيزياء على شكل الكتاب المصري: ع للسرعة، ع0 للسرعة الابتدائية،
 * ج للعجلة، ن للزمن، ف للإزاحة. الموديل ساعات بيكتب v وa وd، فبنحوّلها بعد التوليد
 * حتى لو الكلام في التعليمات اتجاهل.
 */
const SYMBOL_MAP: Array<[RegExp, string]> = [
  [/(?<![A-Za-z])v_?f(?![A-Za-z])/g, "ع"],
  [/(?<![A-Za-z])v_?i(?![A-Za-z])/g, "ع0"],
  [/(?<![A-Za-z])v_?0(?![A-Za-z])/g, "ع0"],
  [/(?<![A-Za-z])v_?final(?![A-Za-z])/g, "ع"],
  [/(?<![A-Za-z])v_?initial(?![A-Za-z])/g, "ع0"],
  [/(?<![A-Za-z])v(?![A-Za-z_])/g, "ع"],
  [/(?<![A-Za-z])u(?![A-Za-z_])/g, "ع0"],
  [/(?<![A-Za-z])a(?![A-Za-z_])/g, "ج"],
  [/(?<![A-Za-z])t(?![A-Za-z_])/g, "ن"],
  [/(?<![A-Za-z])d(?![A-Za-z_])/g, "ف"],
  [/(?<![A-Za-z])s(?![A-Za-z_])/g, "ف"],
  [/(?<![A-Za-z])g(?![A-Za-z_])/g, "ج"],
];

export function normalizeExamNotation(text: string): string {
  let out = text;

  for (const [pattern, replacement] of SYMBOL_MAP) {
    out = out.replace(pattern, replacement);
  }

  return out
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/([0-9²³\)])\s+\(/g, "$1(")
    .replace(/\)\s+(?=[A-Za-z\u0621-\u064A])/g, ")")
    .replace(/[ \t]{2,}/g, " ");
}
