"use client";

import { useState } from "react";

/**
 * شكل السؤال في شاشة الطالب.
 *
 * الشكل بيترسم بعرض الكارت ومحدود الارتفاع، فشكل عريض (٤٩٠٥×٨٦٨ مثلاً) بييجي
 * على موبايل ٣٦٠ بارتفاع ~٦٤ بكسل: مش مقروء، وأهم من كده إن مفيش أي علامة
 * بتقول للطالب إنه يقدر يدوس عليه. الزووم كان موجود في `/figure-viewer` من
 * الأول، بس محدش كان يعرف بيه.
 *
 * فالتلاتة اللي هنا: شارة تكبير ظاهرة على الصورة نفسها، وسطر تحت الشكل لو
 * نسبة عرضه أكبر من ٣:١، واللينك بيفتح العارض في تاب جديد.
 *
 * السطر العريض بيستنى `onLoad` ويقرا `naturalWidth/naturalHeight` من الصورة
 * نفسها، مش من قيمة مخزّنة: الصفوف القديمة في البنك مفيهاش أبعاد، وأبعاد
 * مخزّنة غلط هتخلي السطر يظهر أو يختفي غلط.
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
        <img
          src={src}
          alt={alt}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (!image.naturalWidth || !image.naturalHeight) return;
            setWide(image.naturalWidth / image.naturalHeight > 3);
          }}
          className="max-h-[70vh] w-full rounded-control border border-line bg-white object-contain"
          style={{ objectFit: "contain" }}
        />
        <span
          aria-hidden="true"
          className="mt-1 inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-1 text-[11px] font-bold text-ink-muted"
        >
          <svg
            viewBox="0 0 24 24"
            width="13"
            height="13"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="M15.5 15.5 21 21" />
            <path d="M10.5 7.5v6M7.5 10.5h6" />
          </svg>
          دوس للتكبير
        </span>
      </a>
      {wide ? (
        <p className="mt-1 text-[11px] font-bold text-ink-muted">
          الشكل عريض — دوس عليه للتكبير والتحريك.
        </p>
      ) : null}
    </div>
  );
}
