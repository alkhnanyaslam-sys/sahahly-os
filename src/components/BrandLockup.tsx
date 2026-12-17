import { siteConfig } from "@/config/site";

/**
 * قفل العلامة: «نظملي» هو الاسم اللي بيتقرا، و«NAZEMLY OS» سطر لاتيني صغير تحته.
 * الاتنين مقفولين على بعض كوحدة واحدة، مش كلمتين ملزوقتين جنب بعض.
 */
export default function BrandLockup() {
  return (
    <span className="flex flex-col items-start justify-center leading-none">
      <span className="text-[15px] font-extrabold tracking-tight text-ink">{siteConfig.nameAr}</span>
      <span
        dir="ltr"
        lang="en"
        className="mt-[3px] font-latin text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-muted"
      >
        {siteConfig.name}
      </span>
    </span>
  );
}
