/**
 * مواصفة الأرقام لسؤال: إيه المتغيرات، وإيه العلاقة اللي بتحسب الإجابة.
 *
 * ليه ده موجود: بدّل كل رقم في السؤال وضرب الإجابة في نفس المعامل غلط. في
 * قانون أوم، لو ضربت الجهد والمقاومة في 1.5 التيار مايتغيرش أصلًا، والسؤال
 * اللي جنبه إجابة متغيّرة بيبقى إجابة غلط بثقة. الحل إن الإجابة تتحسب من
 * العلاقة نفسها، مش من معامل.
 *
 * الشرط اللي بيخلّي المواصفة تتخزّن أصلًا: تشغيلها على المتغيرات الأصلية
 * لازم يرجّع نفس الإجابة المخزّنة. مواصفة مش بتعيد إنتاج الإجابة = مرفوضة،
 * مش «تتظبط» لحد ما تظبط.
 */

export interface NumericGiven {
  /** الرقم كما هو مطبوع في نص السؤال. */
  token: string;
  /** اسم المتغير في العلاقة، زي V أو R. */
  name: string;
  value: number;
  /**
   * الرقم ده بيتغيّر في النماذج؟ بيتحدد من النص نفسه: الرقم اللي جنبه وحدة
   * (V، A، Ω، μF، لفة...) بيتغيّر؛ الرقم العريان (0.99، نسبة، عدد ملفات)
   * بيفضل زي ما هو — وإلا يطلع ترانزستور ثابت توزيعه 1.48، وده كلام مش موجود.
   */
  scalable?: boolean;
}

export interface NumericSpec {
  givens: NumericGiven[];
  /** العلاقة اللي بتحسب الإجابة من المتغيرات، زي "V/R". */
  answerExpr: string;
  /** الإجابة المخزّنة كما هي، للمقارنة. */
  answer: string;
}

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";

export function toLatin(input: string): string {
  let out = "";
  for (const ch of input) {
    const i = ARABIC_INDIC.indexOf(ch);
    out += i >= 0 ? String(i) : ch;
  }
  return out;
}

export function parseNumber(input: string): number | null {
  const cleaned = toLatin(input).replace(/,/g, ".").replace(/\s+/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * الرقم اللي في أول نص الإجابة، لو الإجابة زي «50 V» أو «0.1 mA» أو «80%».
 * الإجابة في البنك مكتوبة بالوحدة، والمقارنة محتاجة الرقم لوحده.
 */
export function parseLeadingNumber(input: string | null): number | null {
  if (!input) return null;
  const m = toLatin(input).replace(/\u2212/g, "-").match(/-?\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const value = Number(m[0].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

/* ── حاسبة صغيرة: + - * / ^ والأقواس وأسماء متغيرات. مفيش eval. ── */

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(expr: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j += 1;
      const v = Number(expr.slice(i, j));
      if (!Number.isFinite(v)) throw new Error("رقم مش مفهوم في العلاقة: " + expr.slice(i, j));
      out.push({ t: "num", v });
      i = j;
      continue;
    }
    if (/[A-Za-z_\u0621-\u064A]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[A-Za-z0-9_\u0621-\u064A]/.test(expr[j])) j += 1;
      out.push({ t: "id", v: expr.slice(i, j) });
      i = j;
      continue;
    }
    if ("+-*/^()".includes(ch)) { out.push({ t: "op", v: ch }); i += 1; continue; }
    throw new Error("رمز مش مسموح في العلاقة: " + ch);
  }
  return out;
}

/** يقيّم العلاقة بقيم المتغيرات. بيرمي خطأ لو فيه اسم متغير مش معروف. */
export function evalExpr(expr: string, vars: Record<string, number>): number {
  const toks = tokenize(expr);
  let pos = 0;
  const peek = () => toks[pos];
  const eat = (v: string) => {
    const tok = toks[pos];
    if (tok && tok.t === "op" && tok.v === v) { pos += 1; return true; }
    return false;
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) throw new Error("العلاقة ناقصة");
    if (tok.t === "op" && tok.v === "(") {
      pos += 1;
      const v = parseSum();
      if (!eat(")")) throw new Error("قوس مفتوح من غير قفل");
      return v;
    }
    if (tok.t === "op" && (tok.v === "-" || tok.v === "+")) {
      pos += 1;
      const v = parsePrimary();
      return tok.v === "-" ? -v : v;
    }
    if (tok.t === "num") { pos += 1; return tok.v; }
    if (tok.t === "id") {
      pos += 1;
      const value = vars[tok.v];
      if (typeof value !== "number") throw new Error("متغير مش معروف: " + tok.v);
      return value;
    }
    throw new Error("علاقة مش مفهومة عند: " + JSON.stringify(tok));
  };

  const parsePower = (): number => {
    const base = parsePrimary();
    if (eat("^")) return Math.pow(base, parsePower());
    return base;
  };

  const parseProduct = (): number => {
    let v = parsePower();
    for (;;) {
      if (eat("*")) v *= parsePower();
      else if (eat("/")) {
        const d = parsePower();
        if (d === 0) throw new Error("قسمة على صفر");
        v /= d;
      } else return v;
    }
  };

  const parseSum = (): number => {
    let v = parseProduct();
    for (;;) {
      if (eat("+")) v += parseProduct();
      else if (eat("-")) v -= parseProduct();
      else return v;
    }
  };

  const result = parseSum();
  if (pos !== toks.length) throw new Error("زيادة في العلاقة بعد آخر رقم");
  return result;
}

const TOLERANCE = 1e-6;

function nearly(a: number, b: number): boolean {
  return Math.abs(a - b) <= TOLERANCE * Math.max(1, Math.abs(a), Math.abs(b));
}

export interface SpecVerdict {
  ok: boolean;
  reason?: "bad_spec" | "answer_not_reproduced" | "answer_not_numeric";
  computed?: number;
}

/**
 * هل المواصفة صالحة لهذا الصف؟
 * الشرط الوحيد: تشغيلها على المتغيرات الأصلية يرجّع الإجابة المخزّنة.
 */
export function verifySpec(spec: NumericSpec, storedAnswer: string | null): SpecVerdict {
  if (!spec || !Array.isArray(spec.givens) || !spec.answerExpr) {
    return { ok: false, reason: "bad_spec" };
  }
  const stored = parseLeadingNumber(storedAnswer);
  if (stored === null) return { ok: false, reason: "answer_not_numeric" };

  const vars: Record<string, number> = {};
  for (const given of spec.givens) {
    if (typeof given.value !== "number" || !Number.isFinite(given.value)) {
      return { ok: false, reason: "bad_spec" };
    }
    vars[given.name] = given.value;
  }
  let computed: number;
  try {
    computed = evalExpr(spec.answerExpr, vars);
  } catch {
    return { ok: false, reason: "bad_spec" };
  }
  if (!nearly(computed, stored)) {
    return { ok: false, reason: "answer_not_reproduced", computed };
  }
  return { ok: true, computed };
}

export interface VariantValues {
  /** القيم الجديدة بترتيب المتغيرات، للنص والإجابة. */
  givens: { token: string; name: string; from: number; to: number }[];
  answer: string;
}

/**
 * نموذج جديد: كل المتغيرات مضروبة في معامل، والإجابة محسوبة من العلاقة.
 * ده اللي بيمنع الغلط القديم: في قانون أوم، ضرب V و R في نفس المعامل
 * بيسيب I زي ما هو، وده اللي هيطلع في الإجابة.
 */
export function variantValues(spec: NumericSpec, factor: number, decimals = 2): VariantValues {
  const vars: Record<string, number> = {};
  const givens = spec.givens.map((given) => {
    const to = given.scalable === true ? Number((given.value * factor).toFixed(decimals)) : given.value;
    vars[given.name] = to;
    return { token: given.token, name: given.name, from: given.value, to };
  });
  const computed = evalExpr(spec.answerExpr, vars);
  // الوحدة اللي في الإجابة المخزّنة بتفضل زي ما هي: «50 V» بتبقى «75 V» مش «75».
  const storedMatch = toLatin(spec.answer ?? "").match(/^-?\d+(?:[.,]\d+)?/);
  const suffix = storedMatch ? (spec.answer ?? "").slice(storedMatch[0].length) : "";
  const answer = String(Number(computed.toFixed(decimals))).replace(".", ",") + suffix;
  return { givens, answer };
}
