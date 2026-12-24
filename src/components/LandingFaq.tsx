import Link from "next/link";
import { ChevronDown } from "lucide-react";

/**
 * أسئلة الصفحة الرئيسية: ستة فقط، أقصر إجابة صادقة، والباقي في /faq.
 * <details> أصلية: تفتح وتقفل من غير جافاسكريبت، وبتشتغل مع الكيبورد.
 */
const ITEMS = [
  {
    q: "التصحيح بيمشي إزاي بالظبط؟",
    a: "الطالب بيرفع صور حله، والنظام بيستخرج الأسئلة ويقارنها بنموذج إجابتك سؤال بسؤال، وبيرجّع درجة وتعليق قصير. بعدها إنت بتراجع وتعدّل أي حاجة قبل الاعتماد، والنتيجة النهائية بتاعتك إنت.",
  },
  {
    q: "الأسبوع المجاني شروطه إيه؟",
    a: "سبعة أيام كاملة على حسابك، من غير بطاقة ومن غير أي بيانات دفع. مفيش مبلغ بيتسحب لا في الأسبوع ولا بعده.",
  },
  {
    q: "الاشتراك بكام وبيدفع إزاي؟",
    a: "الاشتراك بيتفق عليه على واتساب قبل أي دفع. مفيش بوابة دفع على الموقع ومفيش سحب تلقائي، والطالب بيحوّل للمدرس مباشرة ويرفع صورة التحويل.",
  },
  {
    q: "الطالب محتاج كود من السنتر عشان يدخل؟",
    a: "لأ. الطالب بيعمل حسابه بنفسه في دقيقة، ويبدأ كويز على أي درس، وأخطاؤه ترجع له على جدول مراجعة. ربط حسابه بالسنتر لسه مش متاح، ولما يفتح هنقول.",
  },
  {
    q: "السنتر فيه أكتر من مدرس، كل واحد بيشوف إيه؟",
    a: "كل مدرس له حسابه وبياناته لوحده، ومحدش بيشوف بيانات مدرس تاني. الاعتماد النهائي لأي درجة لصاحب الحساب قبل ما الطالب يشوفها.",
  },
  {
    q: "بيشتغل من الموبايل؟",
    a: "أيوه، من متصفح الموبايل زي الكمبيوتر، من غير تطبيق تنزّله. شاشة الطالب معمولة للموبايل الأول.",
  },
];

export default function LandingFaq() {
  return (
    <section id="faq" className="scroll-mt-24 border-t border-line/70">
      <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-12">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <p className="eyebrow">أسئلة شائعة</p>
            <h2 className="title mt-3">اللي بيتسأل قبل أول تسجيل</h2>
            <p className="mt-3 text-body text-ink-soft">
              إجابات قصيرة عن اللي شغال فعلًا النهاردة، مش وعود.
            </p>
            <Link href="/faq" className="link-quiet mt-2 min-h-11">
              كل الأسئلة
            </Link>
          </div>

          <div className="divide-y divide-line border-y border-line">
            {ITEMS.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-[0.95rem] font-bold text-ink transition-colors duration-200 ease-smooth hover-text-primary-deep">
                  <span className="min-w-0">{item.q}</span>
                  <ChevronDown
                    size={18}
                    aria-hidden="true"
                    className="shrink-0 text-ink-muted transition-transform duration-200 ease-smooth group-open:rotate-180"
                  />
                </summary>
                <p className="max-w-2xl pb-4 text-body leading-8 text-ink-soft">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
