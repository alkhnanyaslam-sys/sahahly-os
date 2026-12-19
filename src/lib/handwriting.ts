import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { transcribeStudentPaper, type InlineFile } from "@/lib/gemini";

/**
 * نقل ورقة الطالب إلى نص، خطوة مستقلة قبل التصحيح.
 *
 * ليه: لما التصحيح بيقرا الصورة بنفسه، ساعات بيخترع قراءة — بيسيب الأقواس أو
 * الإشارة السالبة — وبعدها يقارن الإجابة اللي اخترعها بنموذج الإجابة ويطلع درجة
 * غلط. الحل إن النقل يحصل مرة واحدة، ويتخزن كنص، والتصحيح يحكم على النص ده هو،
 * من غير ما يشوف الصورة تاني. والنص بيتعرض للمدرس، فيشوف النظام فاهم إيه.
 */

const BUCKET = "paper-transcripts";
const ALLOWED_TYPES = ["text/plain"];

export interface PaperTranscript {
  text: string;
  pages: Array<{ page_index: number; text: string }>;
  model_used: string;
  source_hash: string;
  created_at: string;
}

function sha256(files: InlineFile[]): string {
  const hash = crypto.createHash("sha256");
  for (const file of files) hash.update(file.base64);
  return hash.digest("hex");
}

function objectPath(teacherId: string, submissionId: string): string {
  return `${teacherId}/${submissionId}.txt`;
}

/** ينشئ حاوية النصوص مرة واحدة لو مش موجودة (نفس إعداد التخزين، مش تغيير في البيانات). */
async function ensureBucket(): Promise<void> {
  const admin = createAdminClient();
  const { data } = await admin.storage.getBucket(BUCKET);
  if (data) return;
  await admin.storage.createBucket(BUCKET, { public: false, allowedMimeTypes: ALLOWED_TYPES });
}

/**
 * بيرجّع نص ورقة الطالب: من التخزين لو موجود ومطابق لبصمة الملفات،
 * أو بينقله دلوقتي ويخزنه. النقل لو فشل بيرجّع null، والتصحيح ساعتها
 * بيرجع لصور الورقة زي الأول (النقل ميزة، مش نقطة فشل).
 */
export async function getPaperTranscript(args: {
  teacherId: string;
  submissionId: string;
  pages: InlineFile[];
}): Promise<{ transcript: PaperTranscript | null; status: "hit" | "miss" | "failed"; error?: string }> {
  const admin = createAdminClient();
  const path = objectPath(args.teacherId, args.submissionId);
  const sourceHash = sha256(args.pages);

  try {
    const { data: blob } = await admin.storage.from(BUCKET).download(path);
    if (blob) {
      const parsed = JSON.parse(await blob.text()) as PaperTranscript;
      if (parsed.source_hash === sourceHash && parsed.text.trim().length > 0) {
        return { transcript: parsed, status: "hit" };
      }
    }
  } catch {
    // مفيش نص متخزن — بنكمل وننقل.
  }

  try {
    await ensureBucket();
    const { text, pages, model_used } = await transcribeStudentPaper(args.pages);
    const transcript: PaperTranscript = {
      text,
      pages,
      model_used,
      source_hash: sourceHash,
      created_at: new Date().toISOString(),
    };
    const upload = await admin.storage
      .from(BUCKET)
      .upload(path, JSON.stringify(transcript), { contentType: "text/plain", upsert: true });
    if (upload.error) {
      // النقل نفسه نجح؛ التخزين بس هو اللي فشل. بنكمّل بالنص ده للتصحيح الحالي.
      return { transcript, status: "miss", error: `تعذر تخزين نص الورقة: ${upload.error.message}` };
    }
    return { transcript, status: "miss" };
  } catch (error) {
    return {
      transcript: null,
      status: "failed",
      error: error instanceof Error ? error.message : "تعذر نقل ورقة الطالب إلى نص.",
    };
  }
}
