/**
 * اتجاه النص لكل كتلة على حدة، لا للصفحة كلها.
 * نص إنجليزي داخل صفحة عربية يقلب ترتيب علامات الترقيم لو ورث اتجاه الصفحة،
 * فكل كتلة تسأل عن نصها هي.
 */
const ARABIC = /[\u0600-\u06FF]/g;
const LATIN = /[A-Za-z]/g;

export type BlockDir = "rtl" | "ltr";

export function dirFor(text: string | null | undefined): BlockDir {
  if (!text) return "rtl";
  const arabic = (text.match(ARABIC) ?? []).length;
  const latin = (text.match(LATIN) ?? []).length;
  return latin > arabic ? "ltr" : "rtl";
}

/** خصائص جاهزة للكتلة: الاتجاه والمحاذاة معًا. */
export function bidi(text: string | null | undefined): { dir: BlockDir; align: string } {
  const dir = dirFor(text);
  return { dir, align: dir === "ltr" ? "text-left" : "text-right" };
}

/* ------------------------------------------------------------------ */
/* عزل التعبيرات الرياضية داخل نص عربي                                   */
/* ------------------------------------------------------------------ */

/**
 * التعبير الحسابي أو الزوج المرتّب داخل جملة عربية يتفرّق على المتصفح:
 * الأقواس والفاصلة العربية محايدة، فيقلب الترتيب فيقرأ الطالب (3، 2) بدل (2، 3)
 * و(2-4)/(3-7) بدل (7-3)/(4-2).
 * الحل: نلفّ كل تعبير في عزل LTR (U+2066 … U+2069) فيبقى وحدة واحدة
 * مهما كان اتجاه الفقرة حوله.
 */
const LRI = "\u2066";
const PDI = "\u2069";
const NOTATION_RUN =
  /\([^()]{0,60}[0-9\u0660-\u0669][^()]{0,60}\)|[0-9\u0660-\u0669A-Za-z+\-*/=^×÷√()[\].,،\u060C ]*[+\-*/=^×÷√][0-9\u0660-\u0669A-Za-z+\-*/=^×÷√()[\].,،\u060C ]*/g;

export function isolateNotation(text: string | null | undefined): string {
  if (!text) return "";
  // idempotent: any isolate already in the string is stripped before re-wrapping,
  // so a second render pass cannot nest them.
  const clean = text.replace(/[\u2066-\u2069]/g, "");
  return clean.replace(NOTATION_RUN, (run) => {
    if (!/[0-9\u0660-\u0669]/.test(run)) return run;
    if (run.includes(LRI) || run.includes(PDI)) return run;
    const trimmed = run.replace(/^ +| +$/g, "");
    const leading = run.slice(0, run.indexOf(trimmed));
    const trailing = run.slice(leading.length + trimmed.length);
    return `${leading}${LRI}${trimmed}${PDI}${trailing}`;
  });
}
