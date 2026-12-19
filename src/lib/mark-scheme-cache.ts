import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { transcribeMarkScheme, type InlineFile } from "@/lib/gemini";

/**
 * كاش نص نموذج الإجابة.
 *
 * المشكلة: كل ورقة طالب كانت بتبعت صورة نموذج إجابة المدرس للموديل من الأول،
 * فالمجموعة اللي فيها 40 طالب بتقرا نفس النموذج 40 مرة وتدفع تمنه 40 مرة.
 *
 * الحل: النموذج بيتقرا مرة واحدة لكل امتحان، والنص المستخرج بيتخزن في نفس حاوية
 * التخزين جانب ملف النموذج (mark-schemes/{teacher_id}/cache/{assessment_id}.json).
 * أي ورقة بعد كده بتتصحح على النص، مش على الصورة.
 *
 * صلاحية الكاش مربوطة ببصمة SHA-256 لبايتات ملف النموذج: لو المدرس استبدل النموذج
 * (حتى لو بنفس المسار) البصمة بتتغير والنص بيتقرا من جديد.
 */

const BUCKET = "mark-schemes";
const CACHE_VERSION = 1;

interface CachedMarkScheme {
  version: number;
  source_hash: string;
  model: string;
  text: string;
  created_at: string;
}

function sha256(base64: string): string {
  return crypto.createHash("sha256").update(base64).digest("hex");
}

/**
 * النص المستخرج بيتقبل كنموذج إجابة بس لو فيه دليل إنه نموذج فعلاً:
 * طول معقول، وفيه كلمة سؤال أو إجابة أو درجة. غير كده بنتجاهله.
 */
export function looksLikeAnswerKey(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 200) return false;
  return /السؤال|الإجابة|درجة/.test(trimmed);
}

function cachePath(teacherId: string, assessmentId: string): string {
  return `${teacherId}/cache/${assessmentId}.txt`;
}

export interface MarkSchemeTextResult {
  text: string | null;
  /** "hit": النص كان متخزن واستخدمناه. "miss": قرينا النموذج دلوقتي وخزناه. "none": مفيش نموذج. */
  status: "hit" | "miss" | "none";
  model?: string;
  error?: string;
}

/**
 * بيرجّع نص نموذج الإجابة للامتحان: من الكاش لو موجود ومطابق، أو بنقله من الملف
 * ويخزنه للورق اللي بعده.
 *
 * لو النقل فشل لأي سبب، بيرجّع text = null من غير ما يرمي استثناء،
 * والتصحيح بيكمّل بصورة النموذج زي الأول — الكاش ميزة، مش نقطة فشل.
 */
export async function getMarkSchemeText(args: {
  teacherId: string;
  assessmentId: string;
  file: InlineFile | null;
  subject?: string;
}): Promise<MarkSchemeTextResult> {
  if (!args.file) return { text: null, status: "none" };

  const admin = createAdminClient();
  const path = cachePath(args.teacherId, args.assessmentId);
  const sourceHash = sha256(args.file.base64);

  try {
    const { data: cachedBlob } = await admin.storage.from(BUCKET).download(path);
    if (cachedBlob) {
      const raw = await cachedBlob.text();
      const parsed = JSON.parse(raw) as CachedMarkScheme;
      if (
        parsed.version === CACHE_VERSION &&
        parsed.source_hash === sourceHash &&
        typeof parsed.text === "string" &&
        parsed.text.trim().length > 0
      ) {
        return { text: parsed.text, status: "hit", model: parsed.model };
      }
    }
  } catch {
    // مفيش كاش أو تالف — بنكمل ونقرا النموذج من جديد.
  }

  try {
    const { text, model_used } = await transcribeMarkScheme({
      file: args.file,
      subject: args.subject,
    });

    // حماية: لو النص المستخرج مش شكل نموذج إجابة حقيقي (قصير أوي أو مفيهوش أسئلة)،
    // منخزنهوش ومنستخدموش. التصحيح ساعتها بيكمّل بصورة النموذج زي الأول.
    if (!looksLikeAnswerKey(text)) {
      return { text: null, status: "miss", error: "النص المستخرج مش شكل نموذج إجابة، فاتجاهل." };
    }
    const payload: CachedMarkScheme = {
      version: CACHE_VERSION,
      source_hash: sourceHash,
      model: model_used,
      text,
      created_at: new Date().toISOString(),
    };
    // نص عادي: الحاوية بتقبل الصور وPDF والنص، وده أصغر وأوضح من أي صيغة تانية.
    const upload = await admin.storage.from(BUCKET).upload(path, JSON.stringify(payload), {
      contentType: "text/plain",
      upsert: true,
    });
    if (upload.error) {
      return {
        text: null,
        status: "miss",
        error: `تعذر تخزين نص نموذج الإجابة: ${upload.error.message}`,
      };
    }
    return { text, status: "miss", model: model_used };
  } catch (error) {
    return {
      text: null,
      status: "miss",
      error: error instanceof Error ? error.message : "تعذر نقل نموذج الإجابة.",
    };
  }
}
