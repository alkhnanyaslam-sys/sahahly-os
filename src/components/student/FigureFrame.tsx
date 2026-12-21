"use client";

import { useState } from "react";

/**
 * شكل السؤال في شاشة الطالب.
 *
 * الشكل العريض (نسبة العرض/الارتفاع أكبر من ٣:١) بيتصغّر لعرض الموبايل لدرجة
 * إنه يبقى شريط رمادي مش مقروء، فالطالب مش بيعرف إن فيه حاجة تستاهل إنه يدوس
 * عليها. فالعريض بيتحط في حاوية بتسحب أفقيًا وبيترسم بطوله الكامل (٤٥vh)،
 * يعني مقروء من أول نظرة، والطالب يسحب يمين وشمال. الدوس بيفتح العارض الكامل
 * على أي حال، والسطر تحت الشكل بيقول كده بالنص.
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
  const [wide, setWide] = useState(false);

  return (
    <div>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="group block"
      >
        {wide ? (
          <div className="w-full overflow-x-auto rounded-control border border-line bg-white">
            <img
              src={src}
              alt={alt}
              onLoad={(event) => {
                const image = event.currentTarget;
                if (!image.naturalWidth || !image.naturalHeight) return;
                setWide(image.naturalWidth / image.naturalHeight > 3);
              }}
              className="block h-[45vh] w-auto max-w-none"
            />
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            onLoad={(event) => {
              const image = event.currentTarget;
              if (!image.naturalWidth || !image.naturalHeight) return;
              setWide(image.naturalWidth / image.naturalHeight > 3);
            }}
            className="max-h-[70vh] w-full rounded-control border border-line bg-white object-contain"
          />
        )}
      </a>
      <p className="mt-1 text-[11px] font-bold text-ink-muted">
        {wide
          ? "الشكل عريض — اسحب الشكل أفقيًا، ودوس عليه للتكبير الكامل."
          : "دوس على الشكل للتكبير."}
      </p>
    </div>
  );
}
