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
 *
 * 21 ديسمبر 04:10: النسخة القديمة كانت بترسم اللي بين $...$ بس. وفي البنك
 * 1,208 خلية options_latex و80 جذع stem_latex محفوظين من غير $، فكانوا
 * بيتطبعوا كنص خام: المدرس بيقرا «\\times» و«^{...}» على الورقة المطبوعة.
 * بقى النص اللي شكله رياضيات بيتعرف من غير $ كمان.
 */

/** علامة إن النص ده مش عربي عادي: أمر لاتك أو أس أو رمز سفلي. */
const MATH_HINT = /\^\{|_\{|\\[a-zA-Z]{2,}/;

/** كلمة عربية من ٣ حروف أو أكتر: لو موجودة، النص جملة عربية مش صيغة. */
const ARABIC_WORD = /[\u0621-\u064A]{3,}/;

type Piece = { math: boolean; text: string };

function renderMath(src: string) {
  try {
    return katex.renderToString(src, {
      throwOnError: false,
      displayMode: false,
      trust: false,
      strict: false,
    });
  } catch {
    return null;
  }
}

/** يفصل الصيغ من جملة عربية: الأوامر و^{...} و_{...} لوحدهم، والباقي نص. */
function splitMixed(text: string): Piece[] {
  const out: Piece[] = [];
  const pattern = /\\[a-zA-Z]+(?:\{[^{}]*\})?|[\w\u0621-\u064A]?[\^_]\{[^{}]*\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    if (m.index > last) out.push({ math: false, text: text.slice(last, m.index) });
    out.push({ math: true, text: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ math: false, text: text.slice(last) });
  return out;
}

function plainSegments(text: string): Piece[] {
  if (!MATH_HINT.test(text)) return [{ math: false, text }];
  // جملة عربية فيها صيغة جوه: نطلع الصيغة لوحدها ونسيب الكلام عربي.
  if (ARABIC_WORD.test(text)) return splitMixed(text);
  // مفيش كلمة عربية: النص كله صيغة، زي «7.2 \\times 10^{22} ion».
  return [{ math: true, text }];
}

export function MathText({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <span className={className}>
      {parts.flatMap((part, index) => {
        const pieces: Piece[] =
          part.length > 2 && part.startsWith("$") && part.endsWith("$")
            ? [{ math: true, text: part.slice(1, -1) }]
            : plainSegments(part);
        return pieces.map((piece, pieceIndex) => {
          if (!piece.math) {
            return <span key={`${index}-${pieceIndex}`}>{bidiText(piece.text)}</span>;
          }
          const html = renderMath(piece.text);
          if (!html) {
            return <span key={`${index}-${pieceIndex}`}>{bidiText(piece.text)}</span>;
          }
          return (
            <span
              key={`${index}-${pieceIndex}`}
              dir="ltr"
              style={{ unicodeBidi: "isolate", display: "inline-block" }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        });
      })}
    </span>
  );
}
