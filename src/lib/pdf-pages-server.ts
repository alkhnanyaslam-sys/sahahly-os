/**
 * عدّ صفحات PDF على السيرفر بالمكتبة نفسها (pdfjs)، مش بتخمين regex.
 *
 * العدّ الخفيف في pdf-pages.ts بيدوّر على /Type /Page في البايتات الخام:
 * ملفات PDF الحديثة بتخزّن كائنات الصفحات مضغوطة في object streams،
 * فالعدّ بيرجع null — وكان السيرفر بيعدّي الملف من غير سقف صفحات
 * ويبعته كله للموديل (15 ميجا ممكن تكون مئات الصفحات). هنا العدّ
 * الحقيقي من فهرس الملف، والفشل في القراءة = رفض، مش تجاوز.
 */

export async function countPdfPagesExact(bytes: Buffer): Promise<number | null> {
  try {
    const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: false,
      isEvalSupported: false,
      useWorkerFetch: false,
      disableFontFace: true,
    });
    try {
      const doc = await task.promise;
      return typeof doc.numPages === "number" && doc.numPages > 0 ? doc.numPages : null;
    } finally {
      if (typeof task.destroy === "function") await task.destroy().catch(() => {});
    }
  } catch {
    return null;
  }
}
