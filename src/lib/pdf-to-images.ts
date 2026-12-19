import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";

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
const MAX_PAGES = 20;
const RENDER_SCALE = 1.6;

export interface ConvertedPaper {
  paths: string[];
  converted: boolean;
  pageCount: number;
  error?: string;
}

export async function convertPdfToImages(args: {
  folder: string;
  pdfPath: string;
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

  let images: Buffer[] = [];
  try {
    const { pdf } = await import("pdf-to-img");
    const buffer = Buffer.from(await blob.arrayBuffer());
    const doc = await pdf(buffer, { scale: RENDER_SCALE });

    for await (const page of doc) {
      images.push(page as Buffer);
      if (images.length >= MAX_PAGES) break;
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
