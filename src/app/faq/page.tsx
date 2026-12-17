import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BookOpenCheck, GraduationCap, MessageCircle } from "lucide-react";
import Navbar from "@/components/Navbar";
import { whatsappHref } from "@/lib/wa-link";

export const metadata: Metadata = {
  title: "أسئلة شائعة",
  description:
    "أسئلة المدرس والسنتر والطالب عن منصة NAZEMLY OS، بإجابات عن اللي شغال فعلًا النهاردة.",
};

type Item = { q: string; a: string };
type Group = { id: string; audience: string; icon: "teacher" | "student"; items: Item[] };

const GROUPS: Group[] = [
  {
    id: "teachers",
    audience: "للمدرس والسنتر",
    icon: "teacher",
    items: [
      {
        q: "النظام بيعمل إيه بالظبط؟",
        a: "يصحح أوراق الإجابة بخط اليد ويقارنها بنموذج إجابتك سؤالًا بسؤال، ويسجل حضور الطلاب بالكود، ويتابع اشتراك كل طالب في الشهر، ويولّد امتحانات ونماذج إجابة من امتحان عندك.",
      },
      {
        q: "التصحيح بيشتغل إزاي؟",
        a: "الطالب يرفع صور حله، والنظام يستخرج الأسئلة ويقارنها بنموذج الإجابة، ويرجّع درجة لكل سؤال وتعليق قصير. بعدها أنت تراجع الدرجات وتعدّل أي حاجة قبل ما تعتمدها، والنتيجة النهائية بتاعتك أنت.",
      },
      {
        q: "أنا سنتر فيه أكتر من مدرس، كل واحد بيعمل إيه؟",
        a: "كل مدرس له حسابه لوحده وبياناته منفصلة. وجوه الحساب الواحد المدرس صاحب الحساب يضيف مساعدين بأدوار: مدرس مساعد، ومصحح، واستقبال، وكل واحد يشوف اللي يخصه بس. الاستقبال يسجّل الحضور والاشتراك، والمصحح يراجع الورق، والاعتماد النهائي للمدرس صاحب الحساب.",
      },
      {
        q: "الأسبوع المجاني إيه شروطه؟",
        a: "سبعة أيام كاملة على حسابك، من غير بطاقة ومن غير أي بيانات دفع. مفيش أي مبلغ بيتسحب لا في الأسبوع ولا بعده.",
      },
      {
        q: "وبعد الأسبوع؟",
        a: "تكمل لو حبيت. الاشتراك بيتفق عليه معانا على واتساب، ومفيش بوابة دفع على الموقع ولا سحب تلقائي.",
      },
      {
        q: "الطلاب بيدخلوا إزاي؟",
        a: "كل طالب له كود خاص، بيه يسلّم واجبه من الموبايل، وكود الـ QR بتاعه بيسجل حضوره. وفي نفس الوقت الطالب يقدر يعمل حساب خاص بيه من قسم الطلاب.",
      },
      {
        q: "أقدر أستورد طلابي من ملف؟",
        a: "أيوه، استيراد الطلاب من ملف Excel أو CSV، في خطوة واحدة.",
      },
      {
        q: "الحضور والاشتراكات في نفس المكان؟",
        a: "أيوه. لما تمسح كود الطالب عند الدخول يظهر الحضور وحالة سداد الشهر مع بعض، فتعرف المتأخرات من غير ما ترجع لدفتر.",
      },
      {
        q: "ورق الطلاب محفوظ إزاي؟",
        a: "أوراق الإجابة في حاويات خاصة، وبتُقرأ بروابط موقّتة، والوصول ليها محدد بالأدوار: مدرس، مساعد، مصحح، واستقبال، كل واحد بيشوف اللي يخصه.",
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
        a: "من قسم خاص للطلاب في الصفحة الرئيسية، اضغط «اعمل حساب طالب»، واكتب اسمك وإيميلك وكلمة سر. الحساب مستقل، ومش محتاج كود من السنتر عشان تبدأ.",
      },
      {
        q: "أول ما أدخل هشوف إيه؟",
        a: "شاشة «النهاردة»: بتقولك ابدأ بإيه، ولو عندك أسئلة غلط مستحقة للمراجعة بتعرضها لك، وجنبها موقفك في آخر كويز.",
      },
      {
        q: "الكويز بيشتغل إزاي؟",
        a: "تختار المادة والدرس ومستوى الصعوبة، والنظام يجهّز لك أسئلة، وتجاوب في الوقت المحدد، وتشوف الدرجة والشرح في نفس اللحظة.",
      },
      {
        q: "مراجعة الأخطاء معناها إيه؟",
        a: "أي سؤال تغلط فيه بيتحفظ ويرجع لك تاني: بعد يوم، وبعدها ٣ أيام، وبعدها أسبوع، وبعدها أسبوعين، وبعدها شهر. لو جاوبت صح بيبعد، ولو غلطت بيرجع قريب.",
      },
      {
        q: "الأسئلة مقالية؟",
        a: "الكويزات دلوقتي اختيار من متعدد. الإجابات المكتوبة بنموذج إجابة ونقاط تصحيح لسه مش متاحة، وهنقول لما تبقى جاهزة بدل ما نوعدك بحاجة مش شغالة.",
      },
      {
        q: "مين بيشوف إجاباتي؟",
        a: "حسابك مستقل، واللي بتراجعه بيخصك لوحدك. ربط حسابك بالسنتر لسه مش متاح، ولما يفتح هتشوف درجاتك وحضورك واشتراكك في نفس الشاشة.",
      },
      {
        q: "فيه فلوس على الموقع؟",
        a: "لأ. مفيش دفع على الموقع ولا بطاقة بتتدخل. الاشتراك مع السنتر بيتحدد من السنتر نفسه، والاتفاق عليه بيتم على واتساب.",
      },
      {
        q: "أستخدمه من الموبايل؟",
        a: "أيوه، الشاشات متعمولة للموبايل الأول، وتشتغل من المتصفح من غير تطبيق.",
      },
    ],
  },
];

export default function FaqPage() {
  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-10 sm:px-6">
        <header>
          <p className="eyebrow">أسئلة شائعة</p>
          <h1 className="mt-3 text-3xl font-bold leading-tight text-ink">
            اللي بيتسأل قبل ما تسجّل
          </h1>
          <p className="mt-3 text-ink-muted">
            كل إجابة هنا عن حاجة شغالة في النظام النهاردة. اللي لسه مش شغال بنقول عليه إنه مش شغال.
          </p>
        </header>

        <nav className="mt-6 flex flex-wrap gap-2" aria-label="أقسام الأسئلة">
          {GROUPS.map((group) => (
            <a
              key={group.id}
              href={`#${group.id}`}
              className="rounded-pill border border-line bg-white px-4 py-2 text-sm font-semibold text-ink-soft hover:border-sky-300 hover:text-sky-700"
            >
              {group.audience}
            </a>
          ))}
        </nav>

        {GROUPS.map((group) => {
          const Icon = group.icon === "teacher" ? GraduationCap : BookOpenCheck;
          const accent =
            group.icon === "teacher"
              ? "text-sky-700 bg-sky-50 ring-sky-100"
              : "text-emerald-700 bg-emerald-50 ring-emerald-100";
          return (
            <section key={group.id} id={group.id} className="mt-10 scroll-mt-24">
              <h2 className="flex items-center gap-2 text-xl font-bold text-ink">
                <span className={`flex size-9 items-center justify-center rounded-xl ring-1 ring-inset ${accent}`}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                {group.audience}
              </h2>

              <div className="mt-4 divide-y divide-line overflow-hidden rounded-card border border-line bg-white">
                {group.items.map((item) => (
                  <details key={item.q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
                    <summary className="flex cursor-pointer items-start justify-between gap-3 text-sm font-bold text-ink">
                      <span>{item.q}</span>
                      <span
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-lg leading-none text-ink-muted transition-transform duration-200 group-open:rotate-45"
                      >
                        +
                      </span>
                    </summary>
                    <p className="mt-2 text-sm leading-7 text-ink-soft">{item.a}</p>
                  </details>
                ))}
              </div>
            </section>
          );
        })}

        <section className="mt-10 rounded-card border border-line bg-surface-muted p-5">
          <h2 className="text-base font-bold text-ink">سؤالك مش هنا؟</h2>
          <p className="mt-2 text-sm leading-7 text-ink-soft">
            اسأل على واتساب وهنرد عليك بنفس الصراحة.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Link
              href={whatsappHref("teacher")}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              <MessageCircle size={16} aria-hidden="true" />
              أنا مدرس أو سنتر
            </Link>
            <Link
              href={whatsappHref("student")}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              <MessageCircle size={16} aria-hidden="true" />
              أنا طالب
            </Link>
          </div>
        </section>

        <p className="mt-8">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-sky-700 hover:text-sky-800">
            <ArrowLeft size={16} aria-hidden="true" />
            رجوع للصفحة الرئيسية
          </Link>
        </p>
      </main>
    </>
  );
}
