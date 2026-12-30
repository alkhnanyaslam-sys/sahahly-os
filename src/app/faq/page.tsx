import type { Metadata } from "next";
import { publicMetadata } from "@/lib/seo";
import Link from "next/link";
import DemoHeader from "@/components/entry/DemoHeader";
import { whatsappHref, SUPPORT_PHONE_DISPLAY } from "@/lib/wa-link";
import { egp, priceSentenceFrom, type PricingShape } from "@/lib/pricing";
import { livePricing } from "@/lib/live-pricing";
import { DemoIcon } from "@/components/DemoIcon";
import { PROMO_SENTENCE } from "@/lib/growth";
import { studentLimitsSentence, teacherLimitsSentence } from "@/lib/plan-limits";

export const metadata: Metadata = publicMetadata({
  title: "أسئلة شائعة",
  description:
    "أسئلة المدرس والسنتر والطالب عن منصة NAZEMLY OS، بإجابات عن اللي شغال فعلًا النهاردة.",
  path: "/faq",
});

type Item = { q: string; a: string };
type Group = { id: string; audience: string; icon: "teacher" | "student"; items: Item[] };

function groups(pricing: PricingShape): Group[] {
  return [
  {
    id: "teachers",
    audience: "للمدرس والسنتر",
    icon: "teacher",
    items: [
      {
        q: "النظام بيعمل إيه بالظبط؟",
        a: "بيصحح أوراق الإجابة المكتوبة بإيد، ويقارنها بنموذج إجابتك سؤال سؤال، وبيسجّل حضور الطلاب بالكود، وبيتابع اشتراك كل طالب في الشهر، وبيولّد امتحانات ونماذج إجابة من امتحان عندك.",
      },
      {
        q: "التصحيح بيشتغل إزاي؟",
        a: "الطالب بيرفع صور حله، والنظام بيستخرج الأسئلة ويقارنها بنموذج الإجابة، ويرجّع درجة لكل سؤال وتعليق قصير. بعد كده إنت بتراجع الدرجات وبتعدّل أي حاجة قبل ما تعتمدها، والنتيجة النهائية بتاعتك إنت.",
      },
      {
        q: "أنا سنتر فيه أكتر من مدرس، كل واحد بيعمل إيه؟",
        a: "كل مدرس ليه حسابه لوحده وبياناته منفصلة، ومحدش بيشوف بيانات مدرس تاني. صاحب الحساب هو اللي بيراجع كل ورقة ويعتمد الدرجة قبل ما الطالب يشوفها.",
      },
      {
        q: "الباقة المجانية إيه شروطها؟",
        a: `المجانية دائمة بحدود باقة البداية: ${teacherLimitsSentence("starter")} وتتفعّل مرة واحدة بس لكل حساب عند إنشائه وبعدها ما تظهرش تاني كخيار تفعيل. مفيش بطاقة ولا بيانات دفع ولا مبلغ بيتسحب.`,
      },
      {
        q: "الاشتراك بكام؟",
        a: `${priceSentenceFrom("teacher", pricing)} الاتفاق والتفعيل على واتساب قبل أي دفع، ومفيش بوابة دفع على الموقع ومفيش سحب تلقائي.`,
      },
      {
        q: "إيه سياسة الإلغاء والاسترداد؟",
        a: `تقدر تلغي في أي وقت برسالة واتساب، وحسابك يفضل شغال لحد آخر المدة المدفوعة، ومفيش سحب تلقائي. لو دفعت وحصل خطأ تفعيل من عندنا أو الخدمة ما اشتغلتش بسبب عطل عندنا وما اتصلحش خلال 48 ساعة من بلاغك، تسترد المبلغ كاملًا. في الشهري: إلغاء خلال أول 7 أيام من التفعيل من غير استخدام فعلي (تصحيح أوراق أو امتحانات منشورة لطلاب) يعني استرداد كامل، وبعد كده الاشتراك يكمل لآخر الشهر من غير استرداد عن المتبقي. في السنوي: إلغاء خلال أول 14 يومًا يعني استرداد بعد خصم قيمة الشهور المستخدمة بسعر الاشتراك الشهري، وبعد 14 يومًا مفيش استرداد والحساب يكمل لآخر المدة. باقة ترم الطالب (${egp(pricing.term.price)} جنيهًا لمدة ${pricing.term.days} يومًا) زي السنوي: إلغاء خلال أول 14 يومًا من التفعيل يعني استرداد المبلغ المدفوع فعليًا بعد خصم قيمة الشهور المستخدمة بسعر المذاكرة الذكية الشهري، وبعد 14 يومًا مفيش استرداد عن المدة المتبقية والحساب يكمل لآخر مدة الترم. الاسترداد بنفس وسيلة الدفع خلال 7 أيام عمل من اعتماد الطلب، مع تأكيد على واتساب. رصيد أوراق التصحيح الإضافية غير المستخدم قابل للاسترداد مع الإلغاء خلال نفس المدد.`,
      },
      {
        q: "البرومو كود والعمولة بيتحسبوا إزاي؟",
        a: `ليك برومو كود خاص بيك في إعداداتك الشخصية تشاركه مع طلابك، والطالب بيكتبه عند تفعيل الباقة ودفعها (مش عند التسجيل). ${PROMO_SENTENCE}`,
      },
      {
        q: "ساعات الدعم إمتى؟",
        a: "الدعم متاح كل يوم من 8 صباحًا لـ8 مساءً، ما عدا الجمعة من 6 مساءً لـ8 مساءً (بتوقيت القاهرة)، وبنرد خلال يوم عادة. التواصل على واتساب أو بريد الدعم.",
      },
      {
        q: "ولو الباقة المدفوعة خلصت؟",
        a: "حسابك بيرجع لحدود المجانية الدائمة وبياناتك محفوظة، من غير قفل كامل. التجديد بيتفق عليه معانا على واتساب، ومفيش بوابة دفع على الموقع ولا سحب تلقائي.",
      },
      {
        q: "الطلاب بيدخلوا إزاي؟",
        a: "الطالب بيعمل حسابه وينضم لمجموعة مدرسه من لينك المجموعة. بعد موافقة المدرس بتظهر المجموعة باسم المدرس والمادة في حسابه، ويلاقي كوده عند كل مدرس في «مدرسيني ومجموعاتي». الواجب والكويز والامتحان بيتسلموا إلكترونيًا جوه حسابه من غير بوابة ومن غير صورة، وكود QR بيسجّل حضوره.",
      },
      {
        q: "أقدر أستورد طلابي من ملف؟",
        a: "أيوه، بتستورد الطلاب من ملف Excel أو CSV في خطوة واحدة.",
      },
      {
        q: "الحضور والاشتراكات في نفس المكان؟",
        a: "أيوه. لما تمسح كود الطالب عند الدخول، بيظهر الحضور وحالة سداد الشهر مع بعض، فبتعرف المتأخرات من غير ما ترجع للدفتر.",
      },
      {
        q: "ورق الطلاب محفوظ إزاي؟",
        a: "أوراق الإجابة في حاويات خاصة، وبتتقرا بروابط موقّتة، والوصول ليها محدد بصاحب الحساب بس.",
      },
      {
        q: "أقدر أشتغل من الموبايل؟",
        a: "أيوه، النظام بيشتغل من متصفح الموبايل زي الكمبيوتر، من غير تطبيق تنزّله.",
      },
    ],
  },
  {
    id: "students",
    audience: "للطالب",
    icon: "student",
    items: [
      {
        q: "أعمل حساب طالب إزاي؟",
        a: "من قسم خاص للطلاب في الصفحة الرئيسية، دوس «اعمل حساب طالب»، واكتب اسمك وإيميلك وكلمة السر. الحساب مستقل، ومش محتاج كود من السنتر عشان تبدأ.",
      },
      {
        q: "أول ما أدخل هشوف إيه؟",
        a: "شاشة «النهاردة»: بتقولك ابدأ بإيه، ولو عندك أسئلة غلط مستحقة للمراجعة بتعرضها لك، وجنبها موقفك في آخر كويز.",
      },
      {
        q: "الكويز بيشتغل إزاي؟",
        a: "بتختار المادة والدرس ومستوى الصعوبة، والنظام بيجهّز لك أسئلة، وبتجاوب في الوقت المحدد، وبتشوف الدرجة والشرح في نفس اللحظة.",
      },
      {
        q: "مراجعة الأخطاء معناها إيه؟",
        a: "أي سؤال تغلط فيه بيتحفظ ويرجع لك تاني: بعد يوم، وبعدها 3 أيام، وبعدها أسبوع، وبعدها أسبوعين، وبعدها شهر. لو جاوبت صح بيبعد، ولو غلطت بيرجع قريب.",
      },
      {
        q: "الأسئلة مقالية؟",
        a: "الكويزات اختيار من متعدد، وفي كويزات فيها أسئلة مكتوبة بتكتب إجابتك وتراجعها بنفسك بعد التسليم.",
      },
      {
        q: "مين بيشوف إجاباتي؟",
        a: "حسابك مستقل، واللي بتراجعه بيخصك لوحدك. ربط حسابك بالسنتر لسه مش متاح، ولما يفتح هتشوف درجاتك وحضورك واشتراكك في نفس الشاشة.",
      },
      {
        q: "الباقة المجانية للطالب حدودها إيه؟",
        a: `المجانية دائمة بحدودها: ${studentLimitsSentence("free")} وآخر 10 أخطاء في جدول المراجعة. تتفعّل مرة واحدة بس لكل حساب عند إنشائه وبعدها ما تظهرش تاني كخيار تفعيل، وكل موادك مفتوحة حسب صفك ونظامك وشعبتك.`,
      },
      {
        q: "فيه فلوس على الموقع؟",
        a: `${priceSentenceFrom("student", pricing)} مفيش دفع على الموقع ولا بطاقة بتتدخل، والتفعيل بيتم على واتساب قبل أي دفع. ولو معاك كود خصم من مدرسك اكتبه في شاشة الاشتراك عشان يتحسب على أول اشتراك.`,
      },
      {
        q: "لو احتجت مساعدة أكلم مين؟",
        a: "الدعم متاح كل يوم من 8 صباحًا لـ8 مساءً، ما عدا الجمعة من 6 مساءً لـ8 مساءً (بتوقيت القاهرة)، وبنرد خلال يوم عادة. كلمنا على واتساب أو بريد الدعم.",
      },
      {
        q: "أقدر أغيّر صفي أو نظامي أو لغتي الثانية بعد التسجيل؟",
        a: `لا، الصف والنظام (عام أو بكالوريا) والشعبة واللغة الثانية بيتقفلوا بعد التسجيل عشان أسئلتك ومحتواك يفضلوا مطابقين لمنهجك من غير خلط. لو سجلت حاجة غلط، كلّم الدعم على واتساب ${SUPPORT_PHONE_DISPLAY} وإدارة المنصة هي اللي تقدر تعدّلها.`,
      },
      {
        q: "المحتوى محمي من تصوير الشاشة؟",
        a: "صفحات المحتوى عليها علامة مائية خفيفة مرتبطة بجلستك وإجراءات ويب معقولة لتقليل النسخ، لكن بصراحة الويب ما يقدرش يمنع تصوير الشاشة منعًا كاملًا (كاميرا خارجية مثلًا بره سيطرتنا). العلامة بتخلي أي صورة مسرّبة قابلة للتتبع لصاحب الجلسة.",
      },
      {
        q: "أستخدمه من الموبايل؟",
        a: "أيوه، الشاشات متعمولة للموبايل الأول، وتشتغل من المتصفح من غير تطبيق.",
      },
    ],
  },
  ];
}

export default async function FaqPage() {
  const GROUPS = groups(await livePricing());
  return (
    <>
      <DemoHeader skipHref="/#choose" />
      <main className="entry-hero"><div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <header>
          <p className="eyebrow">أسئلة شائعة</p>
          <h1 className="title mt-3">
            اللي بيتسأل قبل ما تسجّل
          </h1>
          <p className="mt-3 max-w-2xl text-body text-ink-soft">
            كل إجابة هنا عن حاجة شغالة في النظام النهاردة. اللي لسه مش شغال بنقول عليه إنه مش شغال.
          </p>
        </header>

        <nav className="mt-6 flex flex-wrap gap-2" aria-label="أقسام الأسئلة">
          {GROUPS.map((group) => (
            <a
              key={group.id}
              href={`#${group.id}`}
              className="inline-flex min-h-11 items-center rounded-pill border border-line bg-surface px-4 text-sm font-semibold text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
            >
              {group.audience}
            </a>
          ))}
        </nav>

        {GROUPS.map((group) => (
            <section key={group.id} id={group.id} className="mt-12 scroll-mt-24">
              <h2 className="text-xl font-bold text-ink">{group.audience}</h2>

              <div className="mt-4 divide-y divide-line border-y border-line">
                {group.items.map((item) => (
                  <details key={item.q} className="group [&_summary::-webkit-details-marker]:hidden">
                    <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-3 text-sm font-bold text-ink transition-colors hover-text-primary-deep">
                      <span>{item.q}</span>
                      <span
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-lg leading-none text-ink-muted transition-transform duration-200 group-open:rotate-45"
                      >
                        +
                      </span>
                    </summary>
                    <p className="max-w-2xl pb-4 text-sm leading-8 text-ink-soft">{item.a}</p>
                  </details>
                ))}
              </div>
            </section>
        ))}

        <section className="mt-12 border-t border-line pt-6">
          <h2 className="text-base font-bold text-ink">سؤالك مش هنا؟</h2>
          <p className="mt-2 text-sm leading-7 text-ink-soft">
            اسأل على واتساب وهنرد عليك بنفس الصراحة. ولو عندك شكوى أو مشكلة في حسابك، ابعتلنا على{" "}
            <a
              href="mailto:nazmleyy.os@gmail.com?subject=%D8%A7%D9%84%D8%AF%D8%B9%D9%85%20%D9%88%D8%A7%D9%84%D8%B4%D9%83%D8%A7%D9%88%D9%8A"
              className="inline-flex min-h-11 items-center font-bold text-primary-deep underline-offset-4 hover:underline"
              dir="ltr"
            >
              nazmleyy.os@gmail.com
            </a>{" "}
            (الدعم والشكاوي).
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Link
              href={whatsappHref("teacher")}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              <DemoIcon name="message" size={16} />
              أنا مدرس أو سنتر
            </Link>
            <Link
              href={whatsappHref("student")}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              <DemoIcon name="message" size={16} />
              أنا طالب
            </Link>
          </div>
        </section>

        <p className="mt-8">
          <Link href="/" className="link-quiet min-h-11">
            <DemoIcon name="arrow" size={16} />
            رجوع للصفحة الرئيسية
          </Link>
        </p>
      </div>
    </main>
    </>
  );
}
