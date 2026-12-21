"use client";

import { useState } from "react";

/**
 * الصورة في عارض الشكل.
 *
 * السقف ٣ أمثال عرض الشاشة كان بيخلّي الرسمة الواحدة في صورة مقصوصة عريضة
 * (~٣٨٣٥ بكسل فيها ٤ رسومات) حوالي ٢٧٠ بكسل — مقروءة بالسحب، بس مش مقروءة
 * كويس. الصور اللي عرضها الطبيعي فوق ٣٠٠٠ بكسل بقت تاخد سقف ٦ أمثال، وأي
 * حاجة أصغر بتفضل على ٣.
 *
 * القرار من `naturalWidth` بعد التحميل، مش من قيمة في الـURL: الصفوف القديمة
 * مفيهاش أبعاد مخزّنة، وأي رقم مخزّن غلط هيكبّر صورة صغيرة بلا داعي.
 */
export function FigureViewerImage({ url }: { url: string }) {
  const [maxVw, setMaxVw] = useState(300);

  return (
    <div className="w-full overflow-x-auto">
      <img
        src={url}
        alt="شكل السؤال"
        onLoad={(event) => {
          const image = event.currentTarget;
          if (image.naturalWidth > 3000) setMaxVw(600);
        }}
        style={{ width: "auto", maxWidth: `${maxVw}vw`, height: "auto" }}
        className="block"
      />
    </div>
  );
}
