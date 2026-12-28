import { allowRequest, refundRequest } from "@/lib/rate-limit";

/**
 * فرض حدود استهلاك الباقات من مصدر plan-limits الواحد.
 * العدّاد الدائم في القاعدة (rate_limit_hits) بنوافذ يوم و30 يومًا،
 * وكل مسارات نفس الخدمة بتشارك نفس الـbucket عشان الحد ما يتضاعفش
 * بتعدد المسارات (ملخصات الطالب بمساريها مثلًا).
 * ترتيب الفحص شهري الأول: لو اليومي رفض بنرجّع الشهري، فالمحاولة
 * المرفوضة ما تاكلش من رصيد الشهر.
 */

export const DAY_SECONDS = 86_400;
export const MONTH_SECONDS = 30 * 86_400;

export interface QuotaResult {
  allowed: boolean;
  /** رسالة رفض عربية جاهزة للعرض عند الرفض. */
  error?: string;
  /** ردّ الرصيد لو التوليد نفسه فشل بعد السماح. */
  refund: () => Promise<void>;
}

const NOOP_REFUND = async () => {};

export async function consumePlanQuota(input: {
  /** اسم خدمة ثابت، مثل student-assistant أو teacher-summary. */
  service: string;
  subjectId: string;
  perDay?: number | null;
  perMonth?: number | null;
  /** اسم الخدمة بالعربي لرسالة الرفض، مثل «مساعد المذاكرة». */
  label: string;
  planLabel: string;
}): Promise<QuotaResult> {
  const { service, subjectId, perDay, perMonth, label, planLabel } = input;
  const consumed: Array<{ bucket: string; window: number }> = [];
  const refund = async () => {
    for (const item of consumed) {
      await refundRequest(item.bucket, subjectId, item.window);
    }
  };

  if (perMonth != null) {
    const bucket = `${service}-month`;
    if (!(await allowRequest(bucket, subjectId, MONTH_SECONDS, perMonth))) {
      return {
        allowed: false,
        error: `وصلت لحد ${planLabel} في ${label}: ${perMonth} شهريًا. الحد بيتجدد مع دورة الشهر الجاية، أو رقّي باقتك.`,
        refund: NOOP_REFUND,
      };
    }
    consumed.push({ bucket, window: MONTH_SECONDS });
  }
  if (perDay != null) {
    const bucket = `${service}-day`;
    if (!(await allowRequest(bucket, subjectId, DAY_SECONDS, perDay))) {
      await refund();
      return {
        allowed: false,
        error: `وصلت لحد ${planLabel} في ${label}: ${perDay} يوميًا. جرّب بكرة، أو رقّي باقتك لحد أكبر.`,
        refund: NOOP_REFUND,
      };
    }
    consumed.push({ bucket, window: DAY_SECONDS });
  }
  return { allowed: true, refund };
}
