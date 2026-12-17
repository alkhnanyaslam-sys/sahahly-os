/**
 * عرض الأس: «ن^2» على الشاشة تُقرأ غلط، فيتحول ^ إلى أس مرتفع.
 * الأرقام والحروف اللاتينية لها شكل مرتفع في Unicode، فتُستبدل على الشاشة
 * نصًّا. وفي الورق المطبوع يتم التحويل إلى <sup> لأنه يقبل أي أس.
 */

const SUPERSCRIPT: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
  "=": "⁼",
  "(": "⁽",
  ")": "⁾",
  n: "ⁿ",
  i: "ⁱ",
  a: "ᵃ",
  b: "ᵇ",
  c: "ᶜ",
  d: "ᵈ",
  e: "ᵉ",
  f: "ᶠ",
  g: "ᵍ",
  h: "ʰ",
  j: "ʲ",
  k: "ᵏ",
  l: "ˡ",
  m: "ᵐ",
  o: "ᵒ",
  p: "ᵖ",
  r: "ʳ",
  s: "ˢ",
  t: "ᵗ",
  u: "ᵘ",
  v: "ᵛ",
  w: "ʷ",
  x: "ˣ",
  y: "ʸ",
  z: "ᶻ",
};

function toSuper(run: string): string | null {
  const out: string[] = [];
  for (const char of run) {
    const mapped = SUPERSCRIPT[char] ?? SUPERSCRIPT[char.toLowerCase()];
    if (!mapped) return null;
    out.push(mapped);
  }
  return out.join("");
}

/** «ن^2» ← «ن²» — ولو الأس مالوش شكل مرتفع، النص يفضل زي ما هو. */
export function superscript(text: string): string {
  return text
    .replace(/\^\{([^}]{1,6})\}/g, (match, run: string) => toSuper(run) ?? match)
    .replace(/\^([0-9a-zA-Z+\-=()]{1,4})/g, (match, run: string) => toSuper(run) ?? match);
}

/** نسخة الورق: أي أس فاضل يتحول <sup>، لأن الطباعة تقبل أي محتوى. */
export function toPrintSuperscript(escapedText: string): string {
  return superscript(escapedText)
    .replace(/\^\{([^}]{1,12})\}/g, "<sup>$1</sup>")
    .replace(/\^([^\s<^]{1,12})/g, "<sup>$1</sup>");
}
