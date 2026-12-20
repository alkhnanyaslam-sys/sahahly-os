"use client";

import katex from "katex";
import "katex/contrib/mhchem/mhchem.js";
import "katex/dist/katex.min.css";
import { bidiText } from "@/lib/bidi";

/**
 * نص فيه رياضيات بين $...$، والعربي حواليه.
 *
 * القاعدة اللي بتكسر أي حل سطحي: العربية RTL والرياضيات LTR. لو الصيغة اتحطت
 * في سطر عربي من غير عزل، ترتيب الحدود بيتقلب عند الحدود بين الاتجاهين،
 * فالمعادلة بتتطبع بترتيب مختلف عن اللي كتبناه — وده غلط في المادة نفسها،
 * مش غلط في الشكل. فكل صيغة بتتقفل في <span dir="ltr"> وحدها ومعاها
 * unicode-bidi: isolate، واللي حواليها بيتعامل معاه bidiText زي باقي الموقع.
 *
 * mhchem مضاف عشان الصيغ الكيميائية زي H2SO4 والأيونات: $\\ce{...}$.
 */
export function MathText({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <span className={className}>
      {parts.map((part, index) => {
        if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) {
          const html = katex.renderToString(part.slice(1, -1), {
            throwOnError: false,
            displayMode: false,
            trust: false,
            strict: false,
          });
          return (
            <span
              key={index}
              dir="ltr"
              style={{ unicodeBidi: "isolate", display: "inline-block" }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        return <span key={index}>{bidiText(part)}</span>;
      })}
    </span>
  );
}
