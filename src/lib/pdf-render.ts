/**
 * سقف أبعاد رندر صفحات PDF على السيرفر.
 *
 * أبعاد الصفحة (MediaBox) بيكتبها صاحب الملف: صفحة 200×200 بوصة عند
 * scale=2 معناها canvas ‏28800×28800‏ (أكتر من 3 جيجا RGBA) من ملف
 * صغير الحجم — قنبلة ذاكرة بتوقع دالة السيرفر. بننزّل الـscale لحد
 * ما الأبعاد تدخل السقف، فالصفحة العادية (A4) ما بتتأثرش خالص.
 */

export const MAX_RENDER_DIMENSION = 2600;
export const MAX_RENDER_PIXELS = 8_388_608; // 8 ميجابكسل ≈ 32MB RGBA كحد أقصى

interface PdfPageLike {
  getViewport: (args: { scale: number }) => { width: number; height: number };
}

/** viewport بنفس الـscale المطلوب، منزّل عند اللزوم عشان يدخل سقف الأبعاد والبكسلات. */
export function cappedViewport<T extends { width: number; height: number }>(
  page: { getViewport: (args: { scale: number }) => T },
  scale: number
): T {
  const viewport = page.getViewport({ scale });
  const { width, height } = viewport;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("أبعاد صفحة الـPDF مش صالحة للتحويل.");
  }
  const dimensionFactor = Math.min(1, MAX_RENDER_DIMENSION / Math.max(width, height));
  const pixelFactor = Math.min(1, Math.sqrt(MAX_RENDER_PIXELS / (width * height)));
  const factor = Math.min(dimensionFactor, pixelFactor);
  if (factor >= 1) return viewport;
  return page.getViewport({ scale: scale * factor });
}

export type { PdfPageLike };
