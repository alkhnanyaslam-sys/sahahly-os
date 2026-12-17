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
