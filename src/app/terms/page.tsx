import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { STUDENT_TIERS, TEACHER_TIERS, egp } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "شروط الاستخدام",
  description:
    "شروط استخدام NAZEMLY OS: الحساب، التجربة المجانية، الأسعار والدفع، ملكية المحتوى، وحدود التصحيح الآلي.",
};

const UPDATED = "19 ديسمبر 2026";

type Section = { id: string; title: string; body: string[]; list?: string[] };

const SECTIONS: Section[] = [
  {
    id: "service",
    title: "الخدمة",
    body: [
      "NAZEMLY OS (ساهلي) نظام لإدارة مجموعات الدروس والسناتر: تصحيح أوراق الإجابة بالذكاء الاصطناعي بمراجعة المدرس، تسجيل الحضور بالكود، متابعة اشتراكات الشهر، مولّد امتحانات، وتحليل نقاط الضعف. وفيه حساب للطالب بمراجعة أخطاء وملخصات وكويزات وخطط مذاكرة.",
      "باستخدامك المنصة، إنت موافق على الشروط دي. لو مش موافق عليها، متستخدمش الخدمة.",
    ],
  },
  {
    id: "account",
    title: "الحساب",
    body: [
      "لازم تدخل بيانات صحيحة عند التسجيل، وتحدّثها لو اتغيرت. إنت المسؤول عن الحفاظ على كلمة السر وعن أي نشاط بيحصل من حسابك.",
      "الحساب لصاحبه بس. مشاركة الحساب الواحد بين أكتر من شخص ممنوعة، والمنصة بتحدد الاستخدام الآلي أو المتزامن من أجهزة مختلفة.",
      "المدرس مسؤول عن حسابه وعن أي بيانات طلاب بيضيفها، وعن سرية بيانات الدخول بتاعته.",
    ],
  },
  {
    id: "trial",
    title: "التجربة المجانية",
    body: [
      "التجربة أسبوع كامل (7 أيام) بكل مميزات الحساب، من غير بطاقة بنكية ومن غير أي بيانات دفع. مفيش أي مبلغ بيتسحب في التجربة ولا بعدها تلقائيًا.",
      "لما التجربة تخلص، الوصول للخدمة بيقف لحد ما الاشتراك يتفعل. بياناتك بتفضل محفوظة ومش بتتمسح بانتهاء التجربة.",
    ],
  },
  {
    id: "pricing",
    title: "الأسعار والدفع",
    body: [
      "الأسعار بالجنيه المصري، وبتتدفع مقابل استخدام الحساب شهريًا أو سنويًا:",
    ],
    list: [
      `باقة البداية: ${egp(TEACHER_TIERS.find((tier) => tier.id === "starter")?.monthly ?? 0)} جنيه شهريًا، أو ${egp(TEACHER_TIERS.find((tier) => tier.id === "starter")?.yearly ?? 0)} جنيه سنويًا (شهرين مجانًا).`,
      `باقة الاحتراف: ${egp(TEACHER_TIERS.find((tier) => tier.id === "pro")?.monthly ?? 0)} جنيه شهريًا، أو ${egp(TEACHER_TIERS.find((tier) => tier.id === "pro")?.yearly ?? 0)} جنيه سنويًا (شهرين مجانًا).`,
      "باقة السنتر والمؤسسات: السعر بالاتفاق.",
      "أوراق تصحيح إضافية: 500 ورقة بـ 100 جنيه.",
      `باقات الطالب: مجانًا، أو ${egp(STUDENT_TIERS.find((tier) => tier.id === "smart")?.monthly ?? 0)} جنيه شهريًا، أو ${egp(STUDENT_TIERS.find((tier) => tier.id === "camp")?.monthly ?? 0)} جنيه شهريًا.`,
    ],
  },
  {
    id: "payment",
    title: "طريقة الدفع",
    body: [
      "مفيش بوابة دفع على الموقع ومفيش سحب تلقائي من أي بطاقة. التفعيل بيتم بالاتفاق معانا على واتساب أو من شاشة الاشتراك جوه حسابك، وإحنا بنأكد التفعيل بعد استلام المبلغ.",
      "أي تغيير في السعر بيتطبق على التجديد اللي بعده، وبنبلّغ بيه قبل التجديد.",
    ],
  },
  {
    id: "allowed",
    title: "الاستخدام المسموح",
    body: ["ممنوع استخدام المنصة في الحالات دي:"],
    list: [
      "رفع محتوى مش من حقك، أو صور أوراق طلاب من غير موافقة المدرس المسؤول عنهم.",
      "محاولة الوصول لبيانات حساب تاني، أو تجاوز الصلاحيات، أو استخراج بيانات المنصة آليًا.",
      "استخدام المنصة في غش امتحانات رسمية أو أي نشاط مخالف للقانون.",
      "إرسال رسائل واتساب فيها إساءة أو ترويج لغير الخدمة من خلال النظام.",
    ],
  },
  {
    id: "ownership",
    title: "ملكية المحتوى",
    body: [
      "أوراق الإجابة، ونماذج الإجابة، والمذكرات، وبيانات الطلاب كلها ملك للمدرس أو للطالب صاحبها. المنصة بتاخد ترخيص تشغيل محدود بس، عشان تعالج المحتوى ده وتخزنه وتعرضه لصاحبه.",
      "مش بنبيع المحتوى ده، ومش بنستخدمه في تدريب موديلات، ومش بنشاركه مع أي طرف تاني غير المزوّدين التقنيين المذكورين في سياسة الخصوصية.",
      "الشعار والتصميم والكود ملك للمنصة، وممنوع نسخهم أو إعادة استخدامهم من غير إذن.",
    ],
  },
  {
    id: "ai-limits",
    title: "التصحيح الآلي وحدوده",
    body: [
      "التصحيح بيتم بموديل ذكاء اصطناعي، وممكن يغلط في قراءة خط اليد أو في تقدير درجة سؤال. عشان كده النتيجة بتظهر للمدرس كاقتراح، وهو اللي يعتمدها أو يعدّلها قبل ما تنشر للطالب.",
      "إحنا مش بنضمن درجة معينة لأي طالب، والدرجة الرسمية هي اللي المدرس بيعتمدها. راجع أي نتيجة قبل ما تعتمد عليها في قرار مهم.",
    ],
  },
  {
    id: "suspension",
    title: "إيقاف الحساب",
    body: [
      "الاشتراك المنتهي بيوقف الوصول للخدمة لحد التجديد، وده سلوك النظام نفسه.",
      "ممكن نوقف أو نلغي أي حساب بيخالف الشروط دي أو بيستخدم النظام بشكل يضر بغيره أو بالخدمة، وبنبلّغ صاحب الحساب بالسبب.",
    ],
  },
  {
    id: "liability",
    title: "حدود المسؤولية",
    body: [
      "الخدمة بتتقدم «زي ما هي». بنشتغل إنها تفضل شغالة ومظبوطة، بس مش بنضمن إنها هتشتغل من غير توقف أو خطأ في كل وقت.",
      "مسؤوليتنا في أي حالة محدودة بقيمة الاشتراك اللي دفعته في آخر 3 شهور، ومش بنتحمل أي خسارة غير مباشرة ناتجة عن استخدام أو تعذر استخدام الخدمة.",
    ],
  },
  {
    id: "law",
    title: "القانون والتغييرات",
    body: [
      "الشروط دي بتخضع لقانون جمهورية مصر العربية. أي تغيير بننشره على الصفحة دي بتاريخ جديد، والتغيير بيسري من تاريخ النشر.",
      "لو عندك سؤال عن الشروط، كلّمنا على واتساب 01016295024.",
    ],
  },
];

export default function TermsPage() {
  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
        <Link href="/" className="link-quiet">
          <ArrowLeft size={15} aria-hidden="true" className="rotate-180" />
          رجوع للصفحة الرئيسية
        </Link>

        <header className="mt-6 max-w-2xl">
          <p className="eyebrow">قانوني</p>
          <h1 className="display mt-3 text-ink">شروط الاستخدام</h1>
          <p className="mt-3 text-body text-ink-soft">
            قواعد استخدام NAZEMLY OS: الحساب، التجربة، الأسعار والدفع، ملكية المحتوى، وحدود التصحيح
            الآلي.
          </p>
          <p className="mt-2 text-caption text-ink-muted">آخر تحديث: {UPDATED}</p>
        </header>

        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
          <nav aria-label="محتويات الشروط" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">المحتويات</p>
            <ul className="mt-3 space-y-1.5">
              {SECTIONS.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="block rounded-control px-2 py-1.5 text-caption font-semibold text-ink-soft transition-colors duration-200 ease-smooth hover:bg-surface-muted hover:text-ink"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <article className="min-w-0 space-y-9">
            {SECTIONS.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-24 border-t border-line pt-6">
                <h2 className="text-lg font-extrabold text-ink">{section.title}</h2>
                {section.body.map((paragraph) => (
                  <p key={paragraph.slice(0, 40)} className="mt-3 text-body leading-8 text-ink-soft">
                    {paragraph}
                  </p>
                ))}
                {section.list ? (
                  <ul className="mt-3 space-y-2">
                    {section.list.map((item) => (
                      <li key={item.slice(0, 40)} className="flex items-start gap-2 text-body leading-8 text-ink-soft">
                        <span className="mt-3 size-1.5 shrink-0 rounded-full bg-sky-600" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}

            <p className="rounded-panel border border-line bg-surface-muted px-4 py-3 text-caption leading-7 text-ink-muted">
              تفاصيل البيانات اللي بتتخزن موجودة في{" "}
              <Link href="/privacy" className="font-semibold text-ink-soft underline underline-offset-4">
                سياسة الخصوصية
              </Link>
              .
            </p>
          </article>
        </div>
      </main>
      <Footer />
    </>
  );
}
