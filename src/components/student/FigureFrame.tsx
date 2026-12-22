"use client";

import { useState } from "react";
import { Maximize2 } from "lucide-react";

/**
 * شكل السؤال في شاشة الطالب.
 *
 * قياس على ٣٦٠px: عرض الكارت الفعلي ~٢٨٨px. شكل نسبة أبعاده ٥:١ (٢٤٠٠×٤٨٢)
 * لو اتعرض بعرض الكارت كامل بيطلع **~٥٨px** — ده ثامبنيل مش رسم: المحاور
 * والأرقام ومسمّيات (أ)(ب)(ج)(د) كلهم بقوا خط رمادي. ولو اتعرض بارتفاع ٤٥vh
 * جوه حاوية بتسحب، في صفحة عربية السحب بيبدأ من اليمين — فالطالب بيفتح سؤال
 * ويلاقي مستطيل أبيض فاضي والرسوم بره الشاشة.
 *
 * فالقاعدة دلوقتي: **الشكل العريض بياخد ارتفاع مقروء (٢٢٠–٢٦٠px) وبيتسحب
 * أفقيًا**، والحاوية `dir="ltr"` عشان السحب يبدأ من أول الشكل (الشمال) مش من
 * آخره. الصورة نفسها لينك يفتح العارض الكامل، وتحتها زرار صريح — الطالب لازم
 * يشوف إن فيه رسم وإنه أكتر من رسم، مش يستنتجها.
 *
 * الشكل العادي (نسبة أقل من ٢٫٢) بيتعرض كامل بعرض الكارت زي الأول.
 */
export function FigureFrame({
  href,
  src,
  alt = "شكل السؤال",
}: {
  href: string;
  src: string;
  alt?: string;
}) {
  const [ratio, setRatio] = useState(0);
  const wide = ratio > 2.2;

  return (
    <div className="mt-3">
      <a href={href} target="_blank" rel="noopener noreferrer" className="block">
        {wide ? (
          <div
            dir="ltr"
            className="w-full overflow-x-auto overscroll-x-contain rounded-control border border-line bg-white"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              onLoad={(event) => {
                const image = event.currentTarget;
                if (!image.naturalWidth || !image.naturalHeight) return;
                setRatio(image.naturalWidth / image.naturalHeight);
              }}
              className="block h-[220px] w-auto max-w-none sm:h-[260px]"
            />
          </div>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={src}
            alt={alt}
            onLoad={(event) => {
              const image = event.currentTarget;
              if (!image.naturalWidth || !image.naturalHeight) return;
              setRatio(image.naturalWidth / image.naturalHeight);
            }}
            className="block max-h-[70vh] w-full rounded-control border border-line bg-white object-contain"
          />
        )}
      </a>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="tap inline-flex items-center gap-1.5 rounded-pill border border-line bg-white px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-surface-muted"
        >
          <Maximize2 size={14} aria-hidden="true" />
          عرض الشكل كامل
        </a>
        {wide ? (
          <span className="text-[11px] font-bold text-ink-muted">
            الشكل عريض — اسحبه لرؤية باقيه، أو دوس عليه لعرضه كامل.
          </span>
        ) : null}
      </div>
    </div>
  );
}
