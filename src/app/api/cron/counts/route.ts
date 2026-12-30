import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { QUESTION_COUNT_TAG } from "@/lib/question-count";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * تحديث كاشات عدّادات البنك يوميًا، خطوة واحدة في كل استدعاء مجدول:
 * printable ثم summaries ثم chapters (البوابتين في مسح واحد من
 * هجرة 087). قبل كده الأربع حسابات كانوا متسلسلين في استدعاء واحد
 * بمهلة 300 ثانية، فأي بطء تحت ضغط البنك كان بيوقع آخرهم أو أولهم
 * فوق مهلة العميل. كل خطوة دلوقتي ليها ميزانيتها الكاملة، ولو خطوة
 * فشلت الكاش القديم بتاعها بيفضل يتخدم وباقي الخطوات بتكمل في
 * مواعيدها. من غير ?step= بيشتغل الكل متسلسلًا (تشغيل يدوي).
 */
type Step = "printable" | "summaries" | "chapters";
const STEPS: Step[] = ["printable", "summaries", "chapters"];
const RPC_BY_STEP: Record<Step, string> = {
  printable: "refresh_printable_counts_cache",
  summaries: "refresh_bank_summaries",
  chapters: "refresh_bank_chapters_cache",
};

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ error: "CRON_SECRET مش مضبوط على السيرفر." }, { status: 500 });
  }
  if ((request.headers.get("authorization") ?? "") !== `Bearer ${secret}`) {
    return Response.json({ error: "مش مسموح." }, { status: 401 });
  }
  const requested = new URL(request.url).searchParams.get("step");
  const steps = requested
    ? STEPS.filter((step) => step === requested)
    : STEPS;
  if (!steps.length) {
    return Response.json({ error: "step غير معروف." }, { status: 400 });
  }

  const admin = createAdminClient();
  const client = admin as unknown as {
    rpc: (fn: string, args?: Record<string, unknown>) => {
      abortSignal: (signal: AbortSignal) => Promise<{
        data: unknown;
        error: { message?: string } | null;
      }>;
    };
  };

  const results: Record<string, unknown> = {};
  let failed = false;
  for (const step of steps) {
    const started = Date.now();
    const { data, error } = await client
      // chapters: null صراحة = البوابتين في مسح واحد، وبيحسم غموض
      // overload بلا وسائط قدام overload بقيمة افتراضية.
      .rpc(RPC_BY_STEP[step], step === "chapters" ? { p_gate_open: null } : undefined)
      .abortSignal(AbortSignal.timeout(270_000));
    if (error) {
      failed = true;
      // الخطأ الخام للتسجيل الخادمي بس، والرد رسالة عامة (بند أمن ٢٠).
      console.error(`[cron/counts] ${step} refresh failed:`, error.message);
      results[step] = null;
    } else {
      results[step] = data;
    }
    results[`${step}_ms`] = Date.now() - started;
  }

  revalidateTag("printable-counts");
  revalidateTag(QUESTION_COUNT_TAG);
  revalidateTag("bank-subjects");
  revalidateTag("ministry-counts");
  // خريطة المواد المرجعية بتتزرع بهجرات بره التطبيق (بكالوريا 071):
  // إبطال يومي على الأقل عشان زرع ما يفضلش مختفي ورا كاش الخيارات.
  revalidateTag("signup-options");
  return Response.json({ ok: !failed, ...results }, { status: failed ? 500 : 200 });
}
