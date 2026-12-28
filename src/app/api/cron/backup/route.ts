import { advanceBackupVerify, advanceDatabaseBackup, latestBackup } from "@/lib/db-backup";
import { sweepStaleSubmissions, removeOrphanUploads, removeOwnerlessFiles } from "@/lib/maintenance";
import { escapeHtml } from "@/lib/escape-html";
import { sendMail, mailerConfigured } from "@/lib/mailer";
import { OWNER_EMAIL } from "@/lib/owner-email";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * نسخة احتياطية يومية. Vercel Cron بينادي الراوت ده وبتبعت معاه
 * Authorization: Bearer ${CRON_SECRET} لو المتغير موجود في المشروع.
 *
 * لو فشلت، مش بنسكت: بنبعت إيميل لصاحب المنتج بالخطأ، وبنرجّع 500
 * عشان الـCron في Vercel يبان أحمر كمان. باكاب بيسكت وهو واقف أسوأ من
 * مفيش باكاب، لأنه بيطمّن على الفاضي.
 */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

async function alertOwner(subject: string, text: string) {
  if (!mailerConfigured()) return;
  try {
    await sendMail({
      to: OWNER_EMAIL,
      subject,
      text,
      // نص التنبيه فيه رسائل خطأ خارجية: يتهرب الأول، وبعدين فواصل الأسطر بس تبقى <br/>.
      html: `<div dir="rtl" style="font-family:system-ui">${escapeHtml(text).replace(/\n/g, "<br/>")}</div>`,
    });
  } catch {
    // الإيميل نفسه فشل — مش بنخبي الفشل الأصلي بسببه.
  }
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return Response.json({ error: "CRON_SECRET مش مضبوط على السيرفر." }, { status: 500 });
  }
  if (!authorized(request)) {
    return Response.json({ error: "مش مسموح." }, { status: 401 });
  }

  try {
    // تقدّم مجزأ واحد: النسخة الشاملة (بنك الأسئلة) أكبر من طلب واحد،
    // فالكرون يبدأ/يستأنف، وزر المالك يقدر يكمّلها فورًا بحلقة استدعاءات.
    const result = await advanceDatabaseBackup();
    if (result.error || result.status === "failed") {
      await alertOwner(
        "نسخة الاحتياطي اليومية واقفة — NAZEMLY OS",
        `النسخة المجزأة وقفت عند جدول ${result.currentTable ?? "—"}: ${result.error ?? result.status}.\nاتحفظ ${result.rows} صف من ${result.tablesDone}/${result.tables} جدول، والاستئناف من صفحة النسخ الاحتياطي أو الكرون الجاي.`
      );
      return Response.json({ ok: false, ...result }, { status: 500 });
    }
    // نفس المهمة اليومية بتصلّح حاجتين تانيين: أوراق معلّقة، وملفات اترفعت ومحدش كمّلها.
    const stale = await sweepStaleSubmissions().catch(() => 0);
    const orphans = await removeOrphanUploads().catch(() => null);
    const ownerless = await removeOwnerlessFiles().catch(() => null);
    const latest = await latestBackup();
    // ?verify=1 بينزّل النسخة تاني ويتأكد إنها بتقرأ، عشان الباكاب يتثبت مش يتقال.
    const url = new URL(request.url);
    const check =
      url.searchParams.get("verify") === "1" && result.complete
        ? await advanceBackupVerify({ runId: result.runId })
        : null;
    return Response.json({ ok: true, ...result, latest, verify: check, stale_moved: stale, orphans, ownerless });
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ غير معروف";
    await alertOwner(
      "فشل نسخة الاحتياطي اليومية — NAZEMLY OS",
      `نسخة قاعدة البيانات النهاردة فشلت.\n\nالخطأ: ${message}\n\nلازم تتصلح، لأن من غيرها مفيش طريق للرجوع لو البيانات ضاعت.`
    );
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
