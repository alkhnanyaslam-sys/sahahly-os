import crypto from "node:crypto";
// استيراد ثابت لملف الـworker عشان يتضمّن في دالة السيرفر؛ pdfjs بیحمّله وقت التشغيل.
import "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { createAdminClient } from "@/lib/supabase/server";
import { cappedViewport } from "@/lib/pdf-render";

/**
 * تحويل ورقة الطالب المرفوعة كـPDF إلى صور صفحات.
 *
 * القاعدة عند صاحب المنتج: ممنوع نخزّن PDF طالب. وفي نفس الوقت الورقة نفسها
 * هي الدليل اللي الدرجة مبنية عليه، فممنوع تضيع. الحل: وقت الرفع بنحوّل كل
 * صفحة لصورة، بنخزّن الصور في نفس مجلد التسليم (فكل اللي بعد كده بيتعامل معاها
 * زي أي صورة رفعها الطالب)، وبعدها بنحذف ملف الـPDF الأصلي.
 *
 * لو التحويل فشل لأي سبب، منحذفش الـPDF: بنرجّع فشل والتسليم بيتحوّل لمراجعة
 * يدوية، فالورقة تفضل موجودة وما بتضيعش.
 */

const RAW_BUCKET = "raw-submissions";
const DEFAULT_MAX_PAGES = 20;
const RENDER_SCALE = 1.6;

export interface ConvertedPaper {
  paths: string[];
  converted: boolean;
  pageCount: number;
  error?: string;
}

export async function convertPdfToImages(
  args: {
  folder: string;
  pdfPath: string;
    /** سقف صفحات الملف الواحد؛ بيجي من باقة المدرس. */
    maxPages?: number;
  }): Promise<ConvertedPaper> {
  const admin = createAdminClient();

  const { data: blob, error: downloadError } = await admin.storage
    .from(RAW_BUCKET)
    .download(args.pdfPath);

  if (downloadError || !blob) {
    return {
      paths: [args.pdfPath],
      converted: false,
      pageCount: 0,
      error: `تعذر تحميل ملف الـPDF: ${downloadError?.message ?? "غير معروف"}`,
    };
  }

  const maxPages = args.maxPages && args.maxPages > 0 ? args.maxPages : DEFAULT_MAX_PAGES;
  let images: Buffer[] = [];
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const { createCanvas } = await import("@napi-rs/canvas");
    const buffer = new Uint8Array(await blob.arrayBuffer());
    const doc = await pdfjs.getDocument({
      data: buffer,
      useWorkerFetch: false,
      isEvalSupported: false,
      useSystemFonts: false,
    } as never).promise;

    // مفيش قصّ صامت: ملف فوق السقف بيترفض كتحويل (الـPDF يفضل مكانه
    // والورقة تروح مراجعة يدوية) بدل ما صفحات الطالب الأخيرة تضيع
    // والتصحيح يشتغل على ورقة ناقصة.
    if (doc.numPages > maxPages) {
      throw new Error(`الملف فيه ${doc.numPages} صفحة، والحد ${maxPages} صفحة للتسليم الواحد.`);
    }
    const pageCount = doc.numPages;
    for (let index = 1; index <= pageCount; index += 1) {
      const page = await doc.getPage(index);
      const viewport = cappedViewport(page, RENDER_SCALE);
      const canvas = createCanvas(
        Math.ceil(viewport.width),
        Math.ceil(viewport.height),
      );
      const context = canvas.getContext("2d");
      await page.render({
        canvasContext: context,
        viewport,
        canvas,
      } as never).promise;
      images.push(canvas.toBuffer("image/png") as Buffer);
    }
  } catch (error) {
    return {
      paths: [args.pdfPath],
      converted: false,
      pageCount: 0,
      error: error instanceof Error ? error.message : "تعذر تحويل الـPDF لصور.",
    };
  }

  if (images.length === 0) {
    return {
      paths: [args.pdfPath],
      converted: false,
      pageCount: 0,
      error: "الـPDF مفيهوش صفحات قابلة للتحويل.",
    };
  }

  const paths: string[] = [];
  for (let index = 0; index < images.length; index += 1) {
    const name = `${crypto.randomUUID()}-p${index + 1}.png`;
    const path = `${args.folder}/${name}`;
    const { error: uploadError } = await admin.storage
      .from(RAW_BUCKET)
      .upload(path, images[index], { contentType: "image/png", upsert: false });

    if (uploadError) {
      // لو صفحة واحدة فشلت، منكمّلش: منمسحش الـPDF وبنرجّع الفشل.
      return {
        paths: [args.pdfPath],
        converted: false,
        pageCount: images.length,
        error: `تعذر تخزين صفحة من الـPDF: ${uploadError.message}`,
      };
    }
    paths.push(path);
  }

  // الصور اتحفظت كلها، فدلوقتي بس بنشيل الـPDF الأصلي.
  await admin.storage.from(RAW_BUCKET).remove([args.pdfPath]);

  return { paths, converted: true, pageCount: images.length };
}
