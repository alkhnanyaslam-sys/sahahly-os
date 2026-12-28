import { publicMetadata } from "@/lib/seo";
import { CONTEST_CONSENTS } from "@/lib/contest/config";

export const metadata = publicMetadata({
  title: "قواعد المسابقة",
  description: "قواعد مسابقة نظملي: مين يقدر يشارك، وإيه اللي ينفع يترفع، والنقاط بتتحسب إمتى.",
  path: "/contest/rules",
  ogTitle: "قواعد المسابقة | مسابقة نظملي",
});

const RULES = [
  {
    title: "مين يقدر يشارك",
    body: "طالب ثانوية عامة له حساب على نظملي. نفس الحساب، ومفيش حساب تاني للمسابقة.",
  },
  {
    title: "إيه اللي ينفع ترفعه",
    body: "PDF أو صور: مذكرة، ملخص، بنك أسئلة، أو ملف مراجعة. الملف لازم يكون مقروءًا وكاملًا.",
  },
  {
    title: "إمتى تاخد نقاط",
    body: "بعد الفحص والموافقة فقط. الرفع لوحده ما بيديش نقاط، والملف المرفوض أو المكرر ما بيديش نقاط.",
  },
  {
    title: "التكرار",
    body: "بنفحص نفس البايتات، والصور المتشابهة، والنصوص المتشابهة. التشابه النصي بيروح لمراجعة بشرية، لأن الكتب والملخصات بتتشابه فعلًا.",
  },
  {
    title: "سقوف النقاط",
    body: "لكل ملف سقف، ولكل يوم سقف. السقوف بتتفرض على السيرفر مش في الشاشة.",
  },
  {
    title: "التصنيف",
    body: "بنحدد المادة والفصل والدرس. لو التصنيف مش واثق، الملف بيروح لمراجعة بشرية بدل ما نتخمّن.",
  },
  {
    title: "الترتيب",
    body: "بالنقاط المعتمدة. عند التعادل: عدد الملفات المقبولة، ثم أقدم اعتماد.",
  },
  {
    title: "الملكية",
    body: "الملف ملك صاحبه. الاستخدام في المكتبة المشتركة أو في التوليد موافقة منفصلة، وتقدر تسحبها.",
  },
];

export default function RulesPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="title">قواعد المسابقة</h1>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          القواعد دي هي اللي بيشتغل بيها النظام فعلًا، مش نص إرشادي.
        </p>
      </header>

      <div className="grid gap-x-8 sm:grid-cols-2">
        {RULES.map((rule, index) => (
          <section key={rule.title} className="border-t border-line py-4">
            <h2 className="flex items-center gap-2 text-sm font-extrabold">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900 text-xs text-brand-deep dark:text-blue-300">
                {index + 1}
              </span>
              {rule.title}
            </h2>
            <p className="mt-2 text-sm leading-7 text-ink-soft">{rule.body}</p>
          </section>
        ))}
      </div>

      <section className="border-t border-line py-4">
        <h2 className="text-sm font-extrabold">الموافقات</h2>
        <ul className="mt-3 space-y-2 text-sm leading-6 text-ink-soft">
          {CONTEST_CONSENTS.map((consent) => (
            <li key={consent.type}>
              <span className="font-bold text-ink">{consent.label}</span>
              {consent.required ? " (مطلوبة)" : " (اختيارية)"} — {consent.detail}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
