import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * أشكال أسئلة البنك في الكويز.
 *
 * الصف في البنك بيحمل `figures` = مسارات مقصوصة من صفحة المصدر، والشكل نفسه في
 * bucket خاص مش عام. الكويز بيخزّن المسارات مع السؤال، والرابط بيتوقّع وقت
 * **العرض**، مش وقت إنشاء الكويز.
 *
 * ليه: الرابط الموقّع بيعيش ساعة. كويز اتعمل بالليل واتفتح الصبح بروابط ميتة
 * = سؤال مكسور، واللي بيشوفه هو الطالب اللي بيبطأ مش اللي بيسرع. ونفس السبب
 * بيخلّي التوقيع يتكرر في المراجعة: الطالب بيرجع للسؤال بعد التسليم، والرابط
 * اللي اتوقّع مع الفتح ممكن يكون خلص.
 *
 * ومسار اتشال من المخزن مش بيتعرض ناقص: السؤال اللي بيقول «الشكل المقابل»
 * ومفيش قدامه شكل هو نفس العيب اللي البوابة بتوقف عشانه، بس هنا الطالب لوحده.
 */

const BUCKET = "question-figures";
// أربع ساعات: الصفحة اللي بتفضل مفتوحة عند الطالب أطول من ساعة،
// والرابط الموقّع بيموت مع الوقت فالصورة تختفي وهو بيقرا.
const TTL_SECONDS = 14400;

/** المسارات من قيمة `figures` زي ما هي مخزّنة على الصف أو على السؤال. */
export function figurePathsOf(figures: unknown): string[] {
  if (!Array.isArray(figures)) return [];
  const paths: string[] = [];
  for (const figure of figures as { path?: unknown }[]) {
    const path = typeof figure?.path === "string" ? figure.path.trim() : "";
    if (path && !paths.includes(path)) paths.push(path);
  }
  return paths;
}

/** المسارات من قائمة أسئلة مخزّنة: `figures` فيها مسارات، مش روابط. */
export function figurePathsInQuestions(
  questions: { figures?: unknown }[]
): string[] {
  const paths: string[] = [];
  for (const question of questions) {
    for (const path of figurePathsOf(question.figures)) {
      if (!paths.includes(path)) paths.push(path);
    }
  }
  return paths;
}

/**
 * path → رابط موقّع. المسار اللي مش في المخزن مش بيرجع في الخريطة، وصاحبه
 * بيتشال من العرض وبيتعلم إن شكله مش متاح.
 */
export async function signFigurePaths(
  admin: SupabaseClient<Database>,
  paths: string[]
): Promise<Map<string, string>> {
  const signed = new Map<string, string>();
  if (paths.length === 0) return signed;

  const { data } = await admin.storage.from(BUCKET).createSignedUrls(paths, TTL_SECONDS);
  const storageBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1`;
  for (const item of data ?? []) {
    const raw =
      (item as { signedURL?: string }).signedURL ??
      (item as { signedUrl?: string }).signedUrl;
    if (item.path && raw) {
      signed.set(item.path, raw.startsWith("http") ? raw : `${storageBase}${raw}`);
    }
  }
  return signed;
}

export interface FigureUrl {
  url: string;
  /**
   * مسار الشكل في المخزن. العارض (`/figure-viewer`) بياخده ويوقّعه من جديد،
   * فالرابط الموقّع بيفضل ساعة واحدة ومش بيتخزن في أي حاجة.
   */
  path?: string;
  /** مقاس الشكل المخزّن، لو الصف بيعرفه. العارض بيستخدمه للتنبيه بس. */
  w?: number | null;
  h?: number | null;
}

export interface FiguredQuestion {
  figures: FigureUrl[];
  /** السؤال بيعلن شكل ومفيش مسار منه اتوقّع: يتقال بالنص، مش يتعرض ناقص. */
  figure_unavailable?: boolean;
}

/** أشكال سؤال واحد من خريطة الروابط. */
export function figuresFor(
  figures: unknown,
  signed: Map<string, string>
): FiguredQuestion {
  const paths = figurePathsOf(figures);
  const sizes = new Map<string, { w: number | null; h: number | null }>();
  if (Array.isArray(figures)) {
    for (const figure of figures as { path?: unknown; w?: unknown; h?: unknown }[]) {
      const path = typeof figure?.path === "string" ? figure.path.trim() : "";
      if (!path) continue;
      sizes.set(path, {
        w: typeof figure.w === "number" ? figure.w : null,
        h: typeof figure.h === "number" ? figure.h : null,
      });
    }
  }
  const urls: FigureUrl[] = [];
  for (const path of paths) {
    const url = signed.get(path);
    if (!url) continue;
    const size = sizes.get(path) ?? { w: null, h: null };
    urls.push({ url, path, w: size.w, h: size.h });
  }
  if (urls.length > 0) return { figures: urls };
  return paths.length > 0 ? { figures: [], figure_unavailable: true } : { figures: [] };
}
