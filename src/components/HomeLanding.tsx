"use client";

import Link from "next/link";
import AppShowcase from "@/components/AppShowcase";
import { whatsappHref } from "@/lib/wa-link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import {
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  Gauge,
  QrCode,
  Repeat2,
  ScanLine,
  Sparkles,
  MessageCircle,
  Users,
} from "lucide-react";

const CAPABILITIES = [
  {
    icon: ClipboardCheck,
    title: "تصحيح ذكي للورق بخط اليد",
    description: "النظام يقرأ حل الطالب ويقارنه بنموذج إجابتك سؤالًا بسؤال، ويكتب الدرجة والتعليق.",
    outcome: "بدل ساعتين تصحيح، دقائق مراجعة.",
  },
  {
    icon: QrCode,
    title: "حضور واشتراكات على نفس الشاشة",
    description: "امسح كود الطالب عند الدخول فيظهر الحضور وحالة سداد الشهر في نفس اللحظة.",
    outcome: "تعرف متأخرات الشهر في نظرة واحدة.",
  },
  {
    icon: Gauge,
    title: "امتحانات ونماذج إجابة جاهزة",
    description: "من نص امتحان أو صورته، يطلع لك أكثر من نموذج ونموذج إجابة معاه.",
    outcome: "امتحان كامل من غير ما تكتب سؤال.",
  },
  {
    icon: Users,
    title: "أدوار لكل واحد في السنتر",
    description: "مدرس ومساعد ومصحح واستقبال، كل واحد يشوف اللي يخصه بس.",
    outcome: "كل واحد يشتغل من غير ما يدخل في شغل التاني.",
  },
];

const AUDIENCES = [
  {
    icon: ClipboardCheck,
    title: "للمدرس",
    description: "صحّح الورق في دقائق، واعرف مين متأخر في الشهر من غير دفتر.",
  },
  {
    icon: Users,
    title: "للسنتر",
    description: "مدرس ومساعد ومصحح واستقبال، كل واحد له صلاحياته، والاستقبال يسجّل الحضور والاشتراك.",
  },
  {
    icon: BookOpenCheck,
    title: "للطالب",
    description: "يعمل حسابه بنفسه، ياخد كويز على أي درس، وأخطاؤه ترجع له على جدول مراجعة مش مرة واحدة.",
  },
];

const STEPS = [
  { icon: FileUp, title: "الطالب يسلّم", description: "يرفع صور الحل من الموبايل." },
  { icon: ScanLine, title: "النظام يصحّح", description: "يستخرج الأسئلة ويقارنها بنموذج إجابتك." },
  { icon: CheckCircle2, title: "أنت تعتمد", description: "تعدّل أي درجة أو تعليق، وبعدها تظهر النتيجة." },
];

const STUDENT_POINTS = [
  {
    icon: BookOpenCheck,
    title: "تعرف تذاكر إيه النهاردة",
    description: "شاشة واحدة تقول لك ابدأ بإيه، من غير ما تلف على المنهج كله.",
  },
  {
    icon: Repeat2,
    title: "أخطاؤك ترجع لك في وقتها",
    description: "كل سؤال تغلط فيه يتحفظ، ويرجع لك بعد يوم، وبعدها تلاتة، وبعدها أسبوع، لحد ما يثبت.",
  },
  {
    icon: Sparkles,
    title: "كويز على أي درس",
    description: "تختار المادة والدرس، وتجاوب، وتشوف الدرجة والشرح في نفس اللحظة.",
  },
];

const reveal: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

export default function HomeLanding() {
  const reduceMotion = useReducedMotion();
  const initial = reduceMotion ? "visible" : "hidden";

  return (
    <main className="pb-20 lg:pb-0">
      {/* ============ الهيرو: فعل واحد أساسي، وقسم الطلاب جنبه ============ */}
      <section className="aurora relative isolate overflow-hidden border-b border-line/70">
        <div className="mx-auto max-w-page px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-16">
          <motion.div
            className="mx-auto max-w-3xl text-center"
            initial={initial}
            animate="visible"
            variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.08 } } }}
          >
            <motion.span
              variants={reveal}
              className="inline-flex items-center gap-2 rounded-pill border border-sky-200/70 bg-white/80 px-4 py-1.5 text-xs font-semibold text-sky-700 backdrop-blur"
            >
              <Sparkles size={14} aria-hidden="true" />
              منصة للمدرس والسنتر والطالب في مصر
            </motion.span>

            <motion.h1
              variants={reveal}
              className="mt-6 text-balance text-3xl font-bold leading-[1.25] text-ink sm:text-5xl sm:leading-[1.2]"
            >
              المدرس يصحّح أسرع، والسنتر يمسك اشتراكاته
              <span className="mt-2 block bg-gradient-to-l from-sky-600 to-cyan-500 bg-clip-text text-transparent">
                والطالب يعرف غلطه فين
              </span>
            </motion.h1>

            <motion.p variants={reveal} className="mx-auto mt-5 max-w-2xl text-base leading-8 text-ink-soft sm:text-lg">
              ورق الطلبة بيتصحح سؤالًا بسؤال، والحضور بالكود، واشتراك الشهر على شاشة واحدة. والطالب له حسابه:
              أخطاؤه ترجع له في وقتها، وكويز على أي درس.
            </motion.p>

            <motion.div variants={reveal} className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/signup"
                className="btn-primary group w-full px-7 py-3.5 text-base shadow-glow transition-transform duration-200 hover:-translate-y-0.5 sm:w-auto"
              >
                جرّب أسبوعًا كاملًا مجانًا
                <ArrowLeft size={18} aria-hidden="true" className="transition-transform duration-200 group-hover:-translate-x-1" />
              </Link>
              <Link
                href="/student/signup"
                className="btn-student-quiet w-full px-7 py-3.5 text-base transition-transform duration-200 hover:-translate-y-0.5 sm:w-auto"
              >
                <BookOpenCheck size={18} aria-hidden="true" />
                اعمل حساب طالب
              </Link>
            </motion.div>

            <motion.p variants={reveal} className="mt-4 text-sm font-semibold text-ink-soft">
              أول أسبوع مجاني بالكامل · من غير بطاقة ولا التزام
            </motion.p>
          </motion.div>
        </div>
      </section>

      {/* ============ تلاتة بيدخلوا على نفس النظام ============ */}
      <section id="audiences" className="scroll-mt-24 border-b border-line/70">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6 sm:py-16">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">تلاتة بيدخلوا على نفس النظام</p>
            <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-3xl">
              وكل واحد بيشوف اللي يخصه
            </h2>
          </motion.div>

          <motion.div
            className="mt-9 grid gap-4 sm:grid-cols-3"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.07 } } }}
          >
            {AUDIENCES.map((audience) => {
              const Icon = audience.icon;
              return (
                <motion.article key={audience.title} variants={reveal} className="card p-6">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-bold text-ink">{audience.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-ink-soft">{audience.description}</p>
                </motion.article>
              );
            })}
          </motion.div>
        </div>
      </section>

      {/* ============ ما تحصل عليه ============ */}
      <section id="features" className="scroll-mt-24">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6 sm:py-16">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">للمدرس والسنتر</p>
            <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-3xl">
              أربع حاجات بتاخد من يومك أكتر من غيرها
            </h2>
            <p className="mt-3 text-ink-muted">كل واحدة هنا شغالة جوه النظام النهاردة، مش وعد.</p>
          </motion.div>

          <motion.div
            className="mt-9 grid gap-4 sm:grid-cols-2"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.07 } } }}
          >
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <motion.article
                  key={item.title}
                  variants={reveal}
                  className="card p-6 transition-transform duration-200 hover:-translate-y-1"
                >
                  <span className="flex size-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-bold text-ink">{item.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-ink-soft">{item.description}</p>
                  <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    {item.outcome}
                  </p>
                </motion.article>
              );
            })}
          </motion.div>
        </div>
      </section>

      <AppShowcase />

      {/* ============ قسم الطلاب ============ */}
      <section id="students" className="scroll-mt-24 border-y border-emerald-100 bg-emerald-50/50">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6 sm:py-16">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">وللطالب شاشته</p>
            <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-3xl">
              الطالب بيدخل بحسابه، ويذاكر لوحده
            </h2>
            <p className="mt-3 text-ink-muted">
              مش محتاج ولي أمر ولا كود من السنتر. يعمل حسابه، ويبدأ من أول درس.
            </p>
          </motion.div>

          <motion.div
            className="mt-9 grid gap-4 sm:grid-cols-3"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.07 } } }}
          >
            {STUDENT_POINTS.map((point) => {
              const Icon = point.icon;
              return (
                <motion.article key={point.title} variants={reveal} className="rounded-card border border-emerald-200/70 bg-white p-5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 text-sm font-bold text-ink">{point.title}</h3>
                  <p className="mt-1.5 text-xs leading-6 text-ink-soft">{point.description}</p>
                </motion.article>
              );
            })}
          </motion.div>

          <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <Link href="/student/signup" className="btn-student px-7 py-3.5 text-base">
              اعمل حساب طالب
            </Link>
            <Link
              href="/student/login"
              className="text-sm font-semibold text-emerald-800 underline-offset-4 hover:underline sm:px-2"
            >
              عندك حساب؟ ادخل من هنا
            </Link>
          </div>
          <p className="mt-3 text-xs leading-6 text-ink-muted">
            حساب الطالب مجاني للاستخدام، والاشتراك مع السنتر بيتفق عليه مع السنتر نفسه على واتساب. مفيش دفع على الموقع.
          </p>
        </div>
      </section>

      {/* ============ كيف يعمل ============ */}
      <section id="how-it-works" className="scroll-mt-24">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6 sm:py-16">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">كيف يعمل</p>
            <h2 className="mt-3 text-2xl font-bold text-ink sm:text-3xl">من التسليم للنتيجة في تلات خطوات</h2>
          </motion.div>

          <motion.ol
            className="mt-9 grid gap-4 sm:grid-cols-3"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.08 } } }}
          >
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <motion.li key={step.title} variants={reveal} className="rounded-card bg-surface-muted p-5">
                  <div className="flex items-center gap-3">
                    <span className="flex size-8 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white">
                      {index + 1}
                    </span>
                    <Icon size={19} className="text-sky-600" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-sm font-bold text-ink">{step.title}</h3>
                  <p className="mt-1.5 text-xs leading-6 text-ink-soft">{step.description}</p>
                </motion.li>
              );
            })}
          </motion.ol>
        </div>
      </section>

      {/* ============ الإغلاق ============ */}
      <motion.section
        className="border-t border-line/70 bg-white"
        initial={initial}
        whileInView="visible"
        viewport={{ once: true, amount: 0.4 }}
        variants={reveal}
      >
        <div className="mx-auto max-w-page px-4 py-14 text-center sm:px-6 sm:py-16">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">جرّبه على أول مجموعة عندك</h2>
          <p className="mt-3 text-ink-muted">أسبوع كامل على حسابك، وبعديه تكمّل لو عجبك.</p>
          <Link
            href="/signup"
            className="btn-primary mt-7 px-7 py-3.5 text-base shadow-glow transition-transform duration-200 hover:-translate-y-0.5"
          >
            جرّب أسبوعًا كاملًا مجانًا
          </Link>
          <p className="mt-4">
            <Link
              href={whatsappHref("teacher")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm font-semibold text-ink-soft hover:text-emerald-800"
            >
              <MessageCircle size={16} aria-hidden="true" />
              أو اسأل على واتساب قبل ما تسجل
            </Link>
          </p>
        </div>
      </motion.section>
    </main>
  );
}
