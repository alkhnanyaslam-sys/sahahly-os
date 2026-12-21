/**
 * عدّ صفحات ملف PDF في المتصفح قبل الرفع.
 *
 * السبب: صفحات المذكرة بتتحسب على الباقة، ورفع ملف 200 صفحة بيستهلك وقت المستخدم
 * وباقة الطالب قبل ما أي حاجة تتقرا. بنمنعه في المتصفح برسالة واضحة، والسيرفر
 * لسه بيفحص بعد الرفع كخط تاني.
 */

/**
 * أقصى عدد صفحات للملف الواحد.
 *
 * الباقات اللي في السوق: 20 صفحة للملف في المجانية والمذاكرة الذكية، و40 في معسكر
 * التفوق. لحد ما تحديد الباقات يتفعّل في الكود (مهمة الحدود)، بناخد أوسع سقف
 * ونمنع اللي فوقه، وبنقول للمستخدم إن الحد بيتحدد حسب باقته.
 */
export const PDF_PAGE_CAP = 40;

/**
 * يعدّ صفحات PDF من بايتاته نفسها، من غير مكتبات: بيدوّر على كائنات الصفحات
 * (/Type /Page) وبياخد أكبر قيمة /Count في الفهرس لو مالقهاش.
 * بيرجّع null لو مقدرش يحدد، وساعتها الرفع بيكمل والسيرفر هو اللي يفصل.
 */
/**
 * بياخد File من المتصفح، أو Buffer من السيرفر بعد الرفع المباشر للتخزين.
 * نفس العد في الحالتين: الملف بقى مش من الطلب، فالدالة مالهاش لازمة تتقيد بنوع
 * واحد - والحاجة الوحيدة اللي بتفرق إن البايتات جاهزة مش محتاجة arrayBuffer.
 */
export async function countPdfPages(file: File | Buffer): Promise<number | null> {
  try {
    const buffer = Buffer.isBuffer(file) ? new Uint8Array(file) : new Uint8Array(await (file as File).arrayBuffer());
    let text = "";
    const chunk = 8192;
    for (let i = 0; i < buffer.length; i += chunk) {
      text += String.fromCharCode(...buffer.subarray(i, Math.min(i + chunk, buffer.length)));
    }

    const pageMatches = text.match(/\/Type\s*\/Page[^s]/g);
    const counted = pageMatches ? pageMatches.length : 0;

    let declared = 0;
    const counts = text.match(/\/Count\s+(\d+)/g) ?? [];
    for (const entry of counts) {
      const value = Number.parseInt(entry.replace(/[^\d]/g, ""), 10);
      if (Number.isFinite(value) && value > declared) declared = value;
    }

    const best = Math.max(counted, declared);
    return best > 0 ? best : null;
  } catch {
    return null;
  }
}

/** رسالة الرفض الموحّدة لملف أكبر من السقف. */
export function pdfPageCapMessage(pages: number, cap = PDF_PAGE_CAP, planLabel?: string): string {
  const plan = planLabel ? ` على ${planLabel}` : "";
  return `الملف ده فيه ${pages} صفحة، وأقصى عدد صفحات للملف الواحد${plan} ${cap} صفحة. قسّمه أو اختار ملف أصغر.`;
}
