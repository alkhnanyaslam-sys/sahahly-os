import type { ReactNode } from "react";

/**
 * النص العربي المخلوط بمعادلة لاتينية.
 *
 * المشكلة اللي ده بيحلها: في فقرة اتجاهها من اليمين للشمال، المتصفح بيعامل
 * «+» و«=» كعلامات محايدة، فبياخد اتجاه الفقرة (يمين)، ويرتّب المقاطع
 * اللاتينية من اليمين للشمال. النتيجة إن معادلة مخزّنة صح:
 *   4NH3(g) + 3O2(g) = 2N2(g) + 6H2O(v)
 * تتعرض للطالب بالعكس:
 *   6H2O(v) + 3O2(g) = 2N2(g) + 6NH3(g)
 * ودي معادلة تانية خالص — تفاعل غلط في ورقة امتحان.
 *
 * الحل: كل مقطع لاتيني بيتحط في <bdi dir="ltr">، فيتعزل عن اتجاه الفقرة
 * ويتعرض بترتيبه الداخلي زي ما اتخزّن. البيانات نفسها مش بتتغيّر.
 *
 * المشكلة التانية في نفس المكان: في خط النص العادي الحرف O والرقم 0 بيتعرضوا
 * متطابقين تقريبًا، فـ«3O2» بتتقري «302» — وده مركب مش موجود. عشان كده
 * المقاطع المعزولة بتتكتب بخط أحادي المسافة مع صفر مشطوب (slashed-zero).
 */
const CANDIDATE = /[A-Za-z0-9][A-Za-z0-9()[\]{}+\-=/\\.,:·;'"%^_|<>*×÷√~\s]*/g;

export function bidiText(text: string): ReactNode {
  if (!text) return text;
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  CANDIDATE.lastIndex = 0;
  while ((match = CANDIDATE.exec(text)) !== null) {
    const raw = match[0];
    const core = raw.replace(/\s+$/, "");
    if (!/[A-Za-z]/.test(core)) continue;
    const start = match.index;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(
      <bdi
        key={start}
        dir="ltr"
        style={{ fontVariantNumeric: "slashed-zero", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" }}
      >
        {core}
      </bdi>
    );
    last = start + core.length;
  }
  if (last === 0) return text;
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
