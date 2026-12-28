import type { Metadata } from "next";
import { publicMetadata } from "@/lib/seo";
import Link from "next/link";
import DemoHeader from "@/components/entry/DemoHeader";
import { DemoIcon } from "@/components/DemoIcon";
import { SUPPORT_PHONE_DISPLAY } from "@/lib/wa-link";

export const metadata: Metadata = publicMetadata({
  title: "سياسة الخصوصية",
  description:
    "إيه البيانات اللي بيجمعها نظام NAZEMLY OS، ومين بيشوفها، ومين بتتشارك معاه، وإزاي تحذفها.",
  path: "/privacy",
});

const UPDATED = "19 ديسمبر 2026";

type Section = { id: string; title: string; body: string[]; list?: string[] };

const SECTIONS: Section[] = [
  {
    id: "who",
    title: "مين إحنا",
    body: [
      "نظملي (NAZEMLY OS) منصة مصرية لإدارة مجموعات الدروس والسناتر: تصحيح أوراق الطلاب، تسجيل الحضور، متابعة الاشتراكات، ومذاكرة للطالب. المنصة يشغّلها Eslam Sherif في مصر، والتواصل معانا على واتساب " + SUPPORT_PHONE_DISPLAY + ".",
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
      "مفيش حد بيشوف بيانات المدرس أو طلابه غير صاحب الحساب نفسه.",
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
      "لك في أي وقت: تطلب نسخة من بياناتك، تصحّح أي بيان غلط، تحذف حسابك، أو تسأل عن أي بيانات بتخصك. ابعتلنا على واتساب " + SUPPORT_PHONE_DISPLAY + ".",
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
      "بنستخدم كوكيز ضرورية بس: كوكي الجلسة عشان تفضل مسجل الدخول، وكوكي اختيار الوضع الليلي أو الفاتح. مفيش كوكيز تتبع ولا إعلانات ولا أدوات تحليل خارجية زي Google Analytics، ولا تتبع عبر المواقع.",
      "لقياس استخدام المنصة بنعدّ زيارات الأقسام بشكل مجمّع بس (يوم وقسم ودور وعدد)، من غير معرّف مستخدم ولا عنوان IP ولا بصمة جهاز، والعدّ بيتم مرة واحدة لكل قسم في اليوم.",
      "إشعارات الويب اختيارية تمامًا: ما بتتفعّلش إلا بضغطتك وموافقة متصفحك، وبتوصلك بس لأحداث حقيقية (نتيجة أو واجب أو إعلان)، وتقدر توقف أي نوع أو تلغيها خالص من الإعدادات في أي وقت.",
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
      <DemoHeader skipHref="/#choose" />
      <main className="entry-hero"><div className="legal-shell">
        <Link href="/" className="link-quiet min-h-11">
          <DemoIcon name="arrow" size={15} className="rotate-180" />
          رجوع للصفحة الرئيسية
        </Link>

        <header className="mt-6 max-w-2xl">
          <p className="eyebrow">قانوني</p>
          <h1 className="title mt-3">سياسة الخصوصية</h1>
          <p className="mt-3 text-body text-ink-soft">
            إيه البيانات اللي بتتخزن في NAZEMLY OS، ومين بيشوفها، وإزاي تطلبها أو تحذفها.
          </p>
          <p className="mt-2 text-caption text-ink-muted">آخر تحديث: {UPDATED}</p>
        </header>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
          <nav aria-label="محتويات السياسة" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">المحتويات</p>
            <ul className="mt-2">
              {SECTIONS.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="nav-link w-full text-caption"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <article className="min-w-0 max-w-3xl space-y-8">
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
                        <span className="mt-3 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}

            <p className="border-t border-line pt-4 text-caption leading-7 text-ink-muted">
              شروط استخدام المنصة موجودة في{" "}
              <Link href="/terms" className="inline-flex min-h-11 items-center font-semibold text-ink-soft underline underline-offset-4 hover-text-primary-deep">
                صفحة شروط الاستخدام
              </Link>
              .
            </p>
          </article>
        </div>
      </div>
    </main>
    </>
  );
}
