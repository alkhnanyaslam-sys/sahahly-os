import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { QUESTION_COUNT_TAG } from "@/lib/question-count";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * تحديث جدول ملخص عدّادات البنك (printable_counts_cache) يوميًا.
 * الحساب SQL واحد في قاعدة البيانات (migration 048) بدل مسح التطبيق
 * لـ١٢٠ ألف صف. لو فشل تحت الضغط، الملخص القديم بيفضل يتخدم.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ error: "CRON_SECRET مش مضبوط على السيرفر." }, { status: 500 });
  }
  if ((request.headers.get("authorization") ?? "") !== `Bearer ${secret}`) {
    return Response.json({ error: "مش مسموح." }, { status: 401 });
  }
  const admin = createAdminClient();
  const client = admin as unknown as {
    rpc: (fn: string) => {
      abortSignal: (signal: AbortSignal) => Promise<{
        data: unknown;
        error: { message?: string } | null;
      }>;
    };
  };
  const { data, error } = await client
    .rpc("refresh_printable_counts_cache")
    .abortSignal(AbortSignal.timeout(240_000));
  if (error) {
    // الخطأ الخام للتسجيل الخادمي بس، والرد رسالة عامة (بند أمن ٢٠).
    console.error("[cron/counts] printable counts refresh failed:", error.message);
    return Response.json({ ok: false, error: "refresh failed" }, { status: 500 });
  }
  const summaries = await client
    .rpc("refresh_bank_summaries")
    .abortSignal(AbortSignal.timeout(240_000));
  // الفصول لكل بوابة لوحدها: الحسابين مع بعض بيعدوا مهلة القاعدة.
  const chaptersClient = admin as unknown as {
    rpc: (fn: string, args: { p_gate_open: boolean }) => {
      abortSignal: (signal: AbortSignal) => Promise<{
        data: unknown;
        error: { message?: string } | null;
      }>;
    };
  };
  const chaptersRegular = await chaptersClient
    .rpc("refresh_bank_chapters_cache", { p_gate_open: false })
    .abortSignal(AbortSignal.timeout(240_000));
  const chaptersOwner = await chaptersClient
    .rpc("refresh_bank_chapters_cache", { p_gate_open: true })
    .abortSignal(AbortSignal.timeout(240_000));
  if (summaries.error) {
    console.error("[cron/counts] bank summaries refresh failed:", summaries.error.message);
  }
  if (chaptersRegular.error) {
    console.error("[cron/counts] chapters refresh failed:", chaptersRegular.error.message);
  }
  if (chaptersOwner.error) {
    console.error("[cron/counts] owner chapters refresh failed:", chaptersOwner.error.message);
  }
  revalidateTag("printable-counts");
  revalidateTag(QUESTION_COUNT_TAG);
  revalidateTag("bank-subjects");
  revalidateTag("ministry-counts");
  // خريطة المواد المرجعية بتتزرع بهجرات بره التطبيق (بكالوريا 071):
  // إبطال يومي على الأقل عشان زرع ما يفضلش مختفي ورا كاش الخيارات.
  revalidateTag("signup-options");
  return Response.json({
    ok: true,
    rows: data,
    summaries: summaries.error ? null : summaries.data,
    chapters: chaptersRegular.error ? null : chaptersRegular.data,
    chapters_owner: chaptersOwner.error ? null : chaptersOwner.data,
  });
}
