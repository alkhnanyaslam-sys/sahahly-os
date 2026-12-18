import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description:
    "إيه البيانات اللي بيجمعها نظام NAZEMLY OS، ومين بيشوفها، ومين بتتشارك معاه، وإزاي تحذفها.",
};

const UPDATED = "19 ديسمبر 2026";

type Section = { id: string; title: string; body: string[]; list?: string[] };

const SECTIONS: Section[] = [
  {
    id: "who",
    title: "مين إحنا",
    body: [
      "NAZEMLY OS (ساهلي) منصة مصرية لإدارة مجموعات الدروس والسناتر: تصحيح أوراق الطلاب، تسجيل الحضور، متابعة الاشتراكات، ومذاكرة للطالب. المنصة يشغّلها Eslam Sherif في مصر، والتواصل معانا على واتساب 01016295024.",
      "الصفحة دي بتقول بالظبط إيه البيانات اللي بتتخزن، وليه، ومين بيشوفها. مش بنكتب فيها حاجة مش شغالة في النظام.",
    ],
  },
  {
    id: "data",
    title: "البيانات اللي بنجمعها",
    body: ["بناخد البيانات اللي إنت بتدخالها أو اللي بتتولد من استخدامك للنظام، ومش أكتر:"],
    list: [
      "بيانات الحساب: الاسم، البريد الإلكتروني، رقم الموبايل، كلمة السر، ونوع الحساب (مدرس أو طالب).",
      "بيانات الحساب الدراسي: المادة، المرحلة، الصف الدراسي، لغة الدراسة، الدولة.",
      "بيانات الطلاب عند المدرس: الاسم، رقم الموبايل، الصف، كود الطالب، سجل الحضور والغياب، الدرجات، صور أوراق الإجابة، المذكرات اللي بيرفعها، وإيصالات التحويل.",
      "بيانات الطالب في حسابه: إجاباته، الكويزات، أخطاؤه وجدول مراجعتها، الملخصات، ومواعيد امتحاناته.",
      "سجلات تقنية: وقت الدخول ومحاولاته، والصف اللي منه الطلب، ونوع الجهاز — لأمان الحساب ومنع الاستخدام المسيء.",
    ],
  },
  {
    id: "why",
    title: "بنستخدمها ليه",
    body: [
      "لتشغيل الخدمة نفسها: تصحيح الورق ومقارنته بنموذج إجابتك، تسجيل الحضور، حساب الاشتراكات، توليد الامتحانات والملخصات، وإظهار النتائج للطرف اللي ليه حق يشوفها.",
      "ولأمان الحساب: كشف محاولات الدخول الغريبة، ومنع الاستخدام الآلي اللي بيستنزف الخدمة.",
      "مش بنستخدم بياناتك في إعلانات، ومفيش أي أداة تتبع إعلاني على الموقع.",
    ],
  },
  {
    id: "ai",
    title: "التصحيح بالذكاء الاصطناعي",
    body: [
      "لما المدرس يرفع أوراق إجابة، صور الأوراق ونموذج الإجابة بيتبعتوا لموديل Google Gemini لاستخراج الأسئلة ومقارنة كل إجابة بالنموذج. النتيجة بترجع للمدرس كدرجة مقترحة وتعليق قصير.",
      "النتيجة مش بتتنشر للطالب قبل ما المدرس يعتمدها بنفسه، والمدرس يقدر يعدّل أي درجة أو تعليق قبل الاعتماد.",
      "البيانات بتتبعت لموديل جوجل من خلال واجهة الدفع بالاستخدام (API)، وسياسة جوجل في الواجهة دي إن البيانات مش بتتستخدم لتدريب موديلاتها العامة.",
    ],
  },
  {
    id: "who-sees",
    title: "مين بيشوف بياناتك",
    body: ["الوصول مبني على الصلاحيات، ومحدود باللي كل دور محتاجه:"],
    list: [
      "صاحب حساب المدرس: بيشوف كل حاجة في حسابه — طلابه، أوراقهم، درجاتهم، واشتراكاتهم.",
      "المساعدون اللي المدرس بيضيفهم: كل واحد بيشوف الجزء اللي دوره بيسمح بيه (الاستقبال يشوف الحضور والاشتراك، والمصحح يشوف الأوراق).",
      "الطالب: بيشوف بياناته هو بس — درجاته، أخطاؤه، ومذكراته.",
      "فريق المنصة: بيوصل للبيانات التقنية اللازمة للدعم أو لإصلاح مشكلة، وكل دخول إداري بيتسجل في سجل تدقيق.",
    ],
  },
  {
    id: "sharing",
    title: "مين بنشارك البيانات معاه",
    body: [
      "مفيش بيع بيانات، ومفيش مشاركة مع مُعلنين. بنستخدم مزوّدين تقنيين بيشتغلوا ببياناتك عشان الخدمة تشتغل بس:",
    ],
    list: [
      "Supabase: قاعدة البيانات وتخزين الملفات والصور، مع صلاحيات على مستوى كل صف.",
      "Vercel: استضافة الموقع وتشغيله.",
      "Google (Gemini API): تحليل أوراق الإجابة وتوليد الملخصات والكويزات.",
      "مزوّد بريد: لإرسال كود التحقق عند التسجيل واستعادة كلمة السر.",
      "واتساب: لما المدرس يبعت رسالة لولي أمر أو لطالب، الرسالة بتخرج من رقمه أو من رقم المنصة حسب الإعداد.",
    ],
  },
  {
    id: "security",
    title: "الأمان",
    body: [
      "كل الاتصال بالموقع مشفّر بـ HTTPS. كلمات السر بتتخزن مشفّرة عند Supabase Auth، ومحدش في فريق المنصة بيشوفها. قاعدة البيانات بتستخدم صلاحيات على مستوى كل صف (RLS) عشان حساب مدرس مايشوفش بيانات مدرس تاني، والطالب مايشوفش غير بياناته.",
    ],
  },
  {
    id: "retention",
    title: "مدة الاحتفاظ وحقوقك",
    body: [
      "بنحتفظ ببياناتك طول ما حسابك شغال. لو طلبت حذف حسابك، بنحذف بيانات الحساب والطلاب والأوراق المرتبطة بيه، ما عدا السجلات المالية اللي القانون بيلزمنا نحتفظ بيها لمدة أطول.",
      "لك في أي وقت: تطلب نسخة من بياناتك، تصحّح أي بيان غلط، تحذف حسابك، أو تسأل عن أي بيانات بتخصك. ابعتلنا على واتساب 01016295024.",
    ],
  },
  {
    id: "minors",
    title: "الطلاب تحت 18 سنة",
    body: [
      "المنصة بتستخدم في المرحلة الإعدادية والثانوية، وفيه طلاب بيبقوا أقل من 18 سنة. المدرس هو المسؤول عن الحصول على موافقة ولي الأمر قبل رفع بيانات الطالب وصور أوراقه على النظام، وعن إبلاغه بالنتائج.",
    ],
  },
  {
    id: "cookies",
    title: "الكوكيز",
    body: [
      "بنستخدم كوكيز ضرورية بس: كوكي الجلسة عشان تفضل مسجل الدخول، وكوكي اختيار الوضع الليلي أو الفاتح. مفيش كوكيز تتبع ولا إعلانات ولا أدوات تحليل زي Google Analytics.",
    ],
  },
  {
    id: "changes",
    title: "تغييرات على السياسة",
    body: [
      "لو غيّرنا حاجة في الصفحة دي، بنحدّث تاريخ آخر تعديل فوق، والتغيير بيسري من تاريخ النشر. لو التغيير بيأثر على بياناتك بشكل جوهري، بنبلغك على البريد المسجل أو على واتساب.",
    ],
  },
];

export default function PrivacyPage() {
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
          <h1 className="display mt-3 text-ink">سياسة الخصوصية</h1>
          <p className="mt-3 text-body text-ink-soft">
            إيه البيانات اللي بتتخزن في NAZEMLY OS، ومين بيشوفها، وإزاي تطلبها أو تحذفها.
          </p>
          <p className="mt-2 text-caption text-ink-muted">آخر تحديث: {UPDATED}</p>
        </header>

        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
          <nav aria-label="محتويات السياسة" className="lg:sticky lg:top-24 lg:self-start">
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
              شروط استخدام المنصة موجودة في{" "}
              <Link href="/terms" className="font-semibold text-ink-soft underline underline-offset-4">
                صفحة شروط الاستخدام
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
