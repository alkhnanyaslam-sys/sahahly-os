import { liveQuestionCount } from "@/lib/question-count";

export const runtime = "nodejs";

/**
 * عدد أسئلة البنك الحالي للعرض العام (لاندنج الزائر بيحدّث نفسه
 * منه كل دقيقة). الرقم من مصدر واحد مخزّن 60 ثانية في
 * `liveQuestionCount`، والرد نفسه قابل للكاش على الحافة دقيقة.
 */
export async function GET() {
  const count = await liveQuestionCount();
  if (!count) {
    return Response.json(
      { error: "العدد غير متاح لحظيًا." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  return Response.json(count, {
    headers: {
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
