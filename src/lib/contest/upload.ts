import crypto from "node:crypto";
import { CONTEST_ALLOWED_MIME, CONTEST_MAX_FILE_BYTES } from "./config";

/**
 * سياسة رفع الملفات.
 *
 * الملف ما بيعدّيش من جسم دالة: المتصفح بياخد رابط رفع موقّع، بيرفع على
 * التخزين مباشرة، وبعدها بيبلّغ السيرفر. السيرفر بيقرا الجسم المخزَّن ويحسب
 * البصمة بنفسه، فالبصمة اللي جاية من المتصفح اقتراح مش حكم.
 *
 * القواعد هنا نقية وقابلة للاختبار بلا شبكة.
 */

export interface UploadIntent {
  fileName: string;
  mimeType: string;
  fileSize: number;
}

export interface UploadValidation {
  ok: boolean;
  reason?: string;
  /** الامتداد النظيف اللي بيتحط في المسار، مش اسم الملف الأصلي. */
  extension?: string;
  mimeType?: string;
}

/** اسم الملف الآمن: بنرمي كل حاجة غير الحروف والأرقام والنقطة والشرطة. */
export function safeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+/, "")
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : "file";
}

const EXT_BY_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function validateIntent(intent: UploadIntent): UploadValidation {
  if (!Number.isFinite(intent.fileSize) || intent.fileSize <= 0) {
    return { ok: false, reason: "حجم الملف مش مظبوط." };
  }
  if (intent.fileSize > CONTEST_MAX_FILE_BYTES) {
    return { ok: false, reason: "الملف أكبر من 25 ميجابايت." };
  }
  const mime = intent.mimeType.toLowerCase().split(";")[0]?.trim() ?? "";
  const extension = CONTEST_ALLOWED_MIME[mime] ?? EXT_BY_MIME[mime];
  if (!extension) {
    return { ok: false, reason: "الأنواع المسموحة: PDF أو صورة JPG أو PNG أو WebP." };
  }
  return { ok: true, extension, mimeType: mime };
}

/** المسار اللي السيرفر بيحسبه، مش اللي المتصفح بيطلبه. */
export function uploadPath(args: {
  contestId: string;
  participantId: string;
  uploadId: string;
  extension: string;
}): string {
  return `contest/${args.contestId}/${args.participantId}/${args.uploadId}/original.${args.extension}`;
}

export function sha256(buffer: Buffer | Uint8Array): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * فحص التوقيع الفعلي لأول بايتات الملف. الامتداد ادعاء، والتوقيع دليل.
 * الصور: JPEG (FFD8FF)، PNG (89504E47)، WebP (RIFF....WEBP).
 */
export function signatureMatches(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  const head = buffer.subarray(0, 12);

  if (mimeType === "application/pdf") {
    return head.subarray(0, 5).toString("latin1") === "%PDF-";
  }
  if (mimeType === "image/jpeg") {
    return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 &&
      head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a
    );
  }
  if (mimeType === "image/webp") {
    return (
      head.subarray(0, 4).toString("latin1") === "RIFF" &&
      head.subarray(8, 12).toString("latin1") === "WEBP"
    );
  }
  return false;
}

/**
 * بصمة إدراكية بسيطة للصور: متوسط 8x8 على التدرج الرمادي.
 * مش بديل عن pHash حقيقي، لكنها بتلقط الصور المعاد حفظها أو المصغّرة،
 * والصور اللي بيفشل فيها الفحص بتتحول لمراجعة بشرية بدل رفض تلقائي.
 */
export function averageHashFromPixels(pixels: number[], width: number, height: number): string | null {
  if (width < 8 || height < 8 || pixels.length < width * height) return null;
  const cells: number[] = [];
  for (let cy = 0; cy < 8; cy += 1) {
    for (let cx = 0; cx < 8; cx += 1) {
      const x0 = Math.floor((cx * width) / 8);
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / 8));
      const y0 = Math.floor((cy * height) / 8);
      const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / 8));
      let sum = 0;
      let count = 0;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          sum += pixels[y * width + x] ?? 0;
          count += 1;
        }
      }
      cells.push(count > 0 ? sum / count : 0);
    }
  }
  const mean = cells.reduce((a, b) => a + b, 0) / cells.length;
  return cells.map((value) => (value >= mean ? "1" : "0")).join("");
}
