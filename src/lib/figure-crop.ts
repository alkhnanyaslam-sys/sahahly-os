/**
 * قصّ الأشكال من صفحة الوزارة بدل رسمها.
 *
 * الفكرة (قرار المالك): الشكل الموجود في الورقة أصلي من الوزارة، فالأصدق
 * والأرخص إننا نقصّه ونحطه جنب السؤال، بدل ما نرسم دائرة يمكن تكون غلط في
 * حاجة محدش يلاحظها.
 *
 * اللي اتعلمناه بالتجربة على صفحة حقيقية:
 *  ١) الموديل بيرجّع إحداثيات بنسبة 0..1000 لما تطلب 0..1، فالتخمين بيحط
 *     القص في مكان غلط من غير أي خطأ ظاهر. لازم نتأكد من الاتفاقية قبل القص.
 *  ٢) الصفحة ممكن تكون مصوّرة وهي متلفّفة 90 درجة، فالقص بيطلع بالعرض.
 *  ٣) «شكل واحد بس» قاعدة غلط: سؤال اختيار من متعدد ممكن شكله أربع دوائر
 *     (الاختيارات أ، ب، ج، د). القاعدة الصح هي الملكية: كل شكل في القص بتاع
 *     السؤال ده، ومفيش شكل بتاع سؤال تاني.
 *  ٤) المقارنة لازم تكون بنص السؤال الحقيقي من صف البنك، مش بإعادة صياغة.
 *     جرّبت بإعادة صياغة فرفض القص الصحيح — والرفض الغلط ده بيفقد أسئلة سليمة.
 *
 * عشان كده نص السؤال بارامتر إلزامي في التوقيع، مش عُرف: الدالة بترفض تشتغل
 * من غير النص الأصلي.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PixelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class FigureBoxError extends Error {}

/**
 * تحويل الصندوق اللي رجّعه الموديل لبكسل، مع التأكد من الاتفاقية.
 * بيدعم تلات اتفاقيات ويرفض أي حاجة تانية بدل ما يخمّن:
 *  - 0..1   : نسب من أبعاد الصورة.
 *  - 0..1000: مقياس الموديلات الشائع.
 *  - بكسل   : لو الأرقام أكبر من 1000 وأصغر من أبعاد الصورة.
 */
export function toPixelBox(box: Box, imageWidth: number, imageHeight: number): PixelBox {
  const values = [box.x, box.y, box.w, box.h];
  if (values.some((v) => !Number.isFinite(v) || v < 0)) {
    throw new FigureBoxError("إحداثيات الشكل مش أرقام موجبة.");
  }
  if (box.w <= 0 || box.h <= 0) throw new FigureBoxError("عرض أو ارتفاع الشكل صفر.");

  const max = Math.max(box.x + box.w, box.y + box.h);

  if (max <= 1.0001) {
    return {
      x: Math.round(box.x * imageWidth),
      y: Math.round(box.y * imageHeight),
      width: Math.round(box.w * imageWidth),
      height: Math.round(box.h * imageHeight),
    };
  }

  if (max <= 1000) {
    return {
      x: Math.round((box.x / 1000) * imageWidth),
      y: Math.round((box.y / 1000) * imageHeight),
      width: Math.round((box.w / 1000) * imageWidth),
      height: Math.round((box.h / 1000) * imageHeight),
    };
  }

  if (box.x + box.w <= imageWidth * 1.02 && box.y + box.h <= imageHeight * 1.02) {
    return {
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.w),
      height: Math.round(box.h),
    };
  }

  // أرقام مش داخلة في أي اتفاقية: منقصّش على أمل إنها صح.
  throw new FigureBoxError(
    `إحداثيات الشكل مش متطابقة مع أبعاد الصورة (${imageWidth}x${imageHeight}): ${JSON.stringify(box)}`
  );
}

/** هل الصندوق صغير لدرجة إنه غالبًا نقطة أو حرف، مش شكل؟ */
export function isTooSmallToBeAFigure(box: PixelBox, imageWidth: number, imageHeight: number): boolean {
  const areaShare = (box.width * box.height) / (imageWidth * imageHeight);
  return box.width < 40 || box.height < 40 || areaShare < 0.004;
}

export type CropVerdict = "ok" | "foreign_figure" | "unreadable";

export interface CropCheck {
  verdict: CropVerdict;
  note: string;
}

/**
 * الحكم على قص واحد. النص إلزامي: المقارنة بنص السؤال الحقيقي من صف البنك.
 * لو النص فاضي، الدالة بترفض — لأن المقارنة بإعادة صياغة بترفض القص الصحيح
 * (اتجربت فعلًا)، والرفض الغلط بيفقد أسئلة سليمة.
 */
export function requireQuestionText(questionText: string): string {
  const text = questionText?.trim() ?? "";
  if (text.length < 10) {
    throw new FigureBoxError(
      "قص الشكل محتاج نص السؤال الحقيقي من صف البنك؛ المقارنة بإعادة صياغة بترفض القص الصحيح."
    );
  }
  return text;
}

/**
 * شكل الرد اللي بيتوقع من قارئ تاني (موديل غير اللي رسم الصندوق).
 * الحكم بيتحسب هنا في الكود، مش بكلام الموديل.
 */
export interface CropReaderResponse {
  all_belong?: boolean;
  foreign_figure?: boolean;
  readable?: boolean;
  note?: string;
}

export function judgeCrop(reader: CropReaderResponse): CropCheck {
  const note = (reader.note ?? "").trim();
  if (reader.readable === false) {
    return { verdict: "unreadable", note: note || "القص مش مقروء." };
  }
  if (reader.foreign_figure === true || reader.all_belong === false) {
    return { verdict: "foreign_figure", note: note || "القص فيه شكل مش بتاع السؤال." };
  }
  if (reader.all_belong !== true) {
    return { verdict: "unreadable", note: note || "القارئ ما أكّدش إن كل الأشكال بتاعة السؤال." };
  }
  return { verdict: "ok", note };
}
