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
// أي حرف لاتيني، مش A-Z بس: الفرنساوي فيه é وè وà وç، ولما الحرف ده كان
// بره النمط كان المقطع بيتقسم عنده، فالجملة الفرنسية كانت بتطلع مبعترة على
// الصفحة الحقيقية (شوف «La distillation s / che du sel…»).
// الأس المرتفع (10⁻³⁴) والمنخفض أرقام برضه: لما كانوا بره النمط، المقطع بيتقطع
// عند «10» والأس بيتحط على الناحية الغلط (10⁻³⁴ تطلع ⁻³⁴10).
// 21 ديسمبر 04:37: الحروف اليونانية (π θ ω φ) كانت بره النمط، فـ«π/٦» كان
// بيتعزل منها الرقم بس، والشرطة وπ يفضلوا في سطر عربي فيتقلبوا: الورقة
// المطبوعة طلعت «٢/π» بدل «π/٢». الإضافة دي بتعزل الصيغة كلها مرة واحدة.
const CANDIDATE = /[−+±\p{Script=Latin}\p{Script=Greek}\p{Nd}\u00B2\u00B3\u00B9\u2070-\u209F][\p{Script=Latin}\p{Script=Greek}\p{Nd}\u00B2\u00B3\u00B9\u2070-\u209F()[\]{}+\-=/\\.,:;·'"%^_|<>*×÷√~\s]*/gu;

export function bidiText(text: string): ReactNode {
  if (!text) return text;
  // محارف تحكم الاتجاه من نص مخزّن ممكن تقلب عرض السؤال/الإجابة.
  text = text.replace(/[\u202A-\u202E\u2066-\u2069]/g, "");
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  CANDIDATE.lastIndex = 0;
  while ((match = CANDIDATE.exec(text)) !== null) {
    const raw = match[0];
    const core = raw.replace(/\s+$/, "");
    // مقطع زي «2/3» أو «3×10» مفيهوش حرف لاتيني، بس هو معادلة برضه: في سياق
    // عربي بيتعرض معكوس («2/3» تطلع «3/2»)، وده خيار إجابة غلط في ورقة امتحان.
    // الأرقام لوحدها من غير علامة حسابية بتتساب زي ما هي عشان الأرقام العادية
    // في الكلام ماتتغيّرش.
    const looksLikeFormula = /[\p{Script=Latin}\p{Script=Greek}]/u.test(core) || /\p{Nd}\s*[\/+\-=×÷^*·.]\s*\p{Nd}/u.test(core);
    if (!looksLikeFormula) continue;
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
