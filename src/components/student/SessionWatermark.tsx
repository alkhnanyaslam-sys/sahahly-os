import { createHash } from "crypto";

/**
 * علامة مائية خفيفة مرتبطة بجلسة الطالب فوق صفحات المحتوى.
 *
 * حدود الحماية بصراحة: الويب ما يقدرش يمنع تصوير الشاشة ١٠٠٪ — كاميرا
 * خارجية أو أداة نظام بره المتصفح مش في إيدنا. اللي العلامة دي بتعمله
 * إن أي صورة تتسرب بيبقى عليها كود جلسة صاحبها، فالتسريب بيبقى قابل
 * للتتبع وده بيردع أغلب الطلبة. الكود مشتق من معرف الحساب بهاش، من غير
 * اسم أو إيميل أو أي بيانات شخصية ظاهرة.
 *
 * العلامة aria-hidden وpointer-events-none: ما بتعطلش القراءة ولا
 * اللمس ولا قارئ الشاشة.
 */
export default function SessionWatermark({ userId }: { userId: string }) {
  const code = createHash("sha256").update(`nazemly:${userId}`).digest("hex").slice(0, 8).toUpperCase();
  const label = `NAZEMLY · ${code}`;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden select-none">
      <div className="absolute inset-0 grid grid-cols-2 content-around justify-items-center sm:grid-cols-3">
        {Array.from({ length: 12 }).map((_, i) => (
          <span
            key={i}
            className="-rotate-12 whitespace-nowrap text-[13px] font-bold tracking-widest text-slate-900/[0.055]"
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
