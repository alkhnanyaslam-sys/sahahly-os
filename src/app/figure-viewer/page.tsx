import { createAdminClient } from "@/lib/supabase/server";
import { signFigurePaths } from "@/lib/quiz-figures";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * عارض شكل السؤال بالحجم الكامل.
 *
 * الشكل في الكويز بيتعرض بعرض الكارت ومحدود الارتفاع، فشكل عريض (٣٨٣٥×٩٩٠ مثلاً)
 * بييجي على موبايل ٣٦٠ بارتفاع ٨٦ بكسل — مش مقروء، ومفيش فيه حاجة تدوس عليها.
 * الصفحة دي بتعرض الصورة بعرضها الطبيعي جوه صندوق بيتزحلق أفقيًا، فالطالب يقراها
 * من أولها لآخرها. المسار بيتوقّع هنا، ومفيش رابط موقّع بيتخزن في أي مكان.
 *
 * وفيها سقف: العرض المرسوم مبيعدّيش ٣ أمثال عرض الشاشة. صورة مقصوصة من كتاب
 * عرضها ٣٨٣٥ بكسل معناها ~١١ شاشة موبايل وكل رسمة لوحدها ~٣ شاشات — ده مش
 * "بيتقري بالتزحلق"، ده بيتقري بالـpinch، والـpinch مش حل لسؤال في امتحان.
 * السقف بيخلّي الرسمة الواحدة ~٢٧٠ بكسل، والزحلق معقول.
 */

function safePath(value: string | undefined): string {
  const path = typeof value === "string" ? value.trim() : "";
  if (!path.startsWith("figs/")) return "";
  if (path.includes("..") || path.length > 200) return "";
  return path;
}

export default async function FigureViewerPage({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  const params = await searchParams;
  const path = safePath(params?.path);
  const admin = createAdminClient();
  const signed = path ? await signFigurePaths(admin, [path]) : new Map<string, string>();
  const url = path ? signed.get(path) : undefined;

  return (
    <main dir="rtl" className="min-h-screen bg-white">
      <div className="sticky top-0 z-10 border-b border-line bg-white/95 px-3 py-2 backdrop-blur">
        <p className="text-xs font-bold text-ink-muted">
          شكل السؤال بالحجم الكامل — اسحبه أفقيًا لو أوسع من الشاشة.
        </p>
      </div>
      {url ? (
        <div className="w-full overflow-x-auto">
          <img
            src={url}
            alt="شكل السؤال"
            style={{ width: "auto", maxWidth: "300vw", height: "auto" }}
            className="block"
          />
        </div>
      ) : (
        <p className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          شكل السؤال مش متاح دلوقتي. بلّغ المدرس عن السؤال ده.
        </p>
      )}
    </main>
  );
}
