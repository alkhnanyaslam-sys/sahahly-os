"use client";

import Link from "next/link";
import Image from "next/image";
import AppShowcase from "@/components/AppShowcase";
import { whatsappHref } from "@/lib/wa-link";
import { toArabicDigits } from "@/lib/utils";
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


const STUDENT_JOURNEY = [
  {
    title: "حساب لنفسه",
    caption: "يعمل حسابه في دقيقة، من غير كود من السنتر ولا ولي أمر.",
    image: "/student-shots/1-account.png",
    width: 390,
    height: 844,
  },
  {
    title: "اليوم",
    caption: "أول ما يدخل، شاشة واحدة تقول له النهاردة عليه إيه.",
    image: "/student-shots/2-today.png",
    width: 390,
    height: 844,
  },
  {
    title: "كويز على أي درس",
    caption: "يختار المادة والدرس، يجاوب في الوقت، ويشوف الدرجة والشرح في نفس اللحظة.",
    image: "/student-shots/3-quiz.png",
    width: 390,
    height: 844,
  },
  {
    title: "الأخطاء ترجع له",
    caption:
      "كل سؤال يغلط فيه يرجع له على جدول مراجعة: بعد يوم، وبعد ٣ أيام، وبعد أسبوع، وبعد أسبوعين، وبعد شهر.",
    image: "/student-shots/4-mistakes.png",
    width: 390,
    height: 844,
  },
  {
    title: "مذكرته PDF وملخصها",
    caption: "يرفع مذكرته PDF، ويطلع له ملخص منظم للملف.",
    image: "/student-shots/5-summary.png",
    width: 390,
    height: 844,
  },
  {
    title: "أسئلة من نفس الملف",
    caption: "ويعمل على نفس الملف اختبار يقيس فهمه منه، بدل ما يذاكر ويقفل.",
    image: "/student-shots/6-from-file.png",
    width: 390,
    height: 844,
  },
  {
    title: "معسكر ما قبل الامتحان",
    caption: "يدخل مواعيد امتحاناته، ويطلع له خطة لحد الامتحان.",
    image: "/student-shots/7-camp.png",
    width: 390,
    height: 844,
  },
  {
    title: "اشتراكه وإثبات التحويل",
    caption: "يشوف المبلغ المطلوب، يحوّل للمدرس، ويرفع صورة التحويل، ويتابع لحد ما يتأكد الاستلام.",
    image: "/student-shots/8-payments.png",
    width: 390,
    height: 844,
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

      {/* ============ قسم الطالب: رحلة من أول ما يعمل حسابه ============ */}
      <section id="students" className="scroll-mt-24 border-y border-emerald-100 bg-emerald-50/50">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6 sm:py-16">
          <motion.header
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">قسم الطالب</p>
            <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-3xl">
              شاشته هو، من أول ما يعمل حسابه
            </h2>
            <p className="mt-3 text-ink-muted">
              كل حاجة تحت دي شغالة النهاردة على حسابه، من غير كود من السنتر ولا ولي أمر.
            </p>
          </motion.header>

          <ol className="mt-10 space-y-10 sm:mt-12 sm:space-y-14">
            {STUDENT_JOURNEY.map((step, index) => (
              <motion.li
                key={step.title}
                className="grid items-start gap-5 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)] md:gap-10"
                initial={initial}
                whileInView="visible"
                viewport={{ once: true, amount: 0.2 }}
                variants={reveal}
              >
                <div className={index % 2 === 1 ? "md:order-2" : ""}>
                  <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-[1.75rem] border border-emerald-200/70 bg-white">
                    <Image
                      src={step.image}
                      alt={`شاشة ${step.title} في حساب الطالب`}
                      width={step.width}
                      height={step.height}
                      sizes="(max-width: 768px) 100vw, 300px"
                      className="h-auto w-full"
                    />
                  </div>
                </div>
                <div className={index % 2 === 1 ? "md:order-1" : ""}>
                  <span className="text-xs font-bold text-emerald-800">
                    الخطوة {toArabicDigits(index + 1)}
                  </span>
                  <h3 className="mt-2 text-xl font-bold text-ink">{step.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-ink-soft">{step.caption}</p>
                </div>
              </motion.li>
            ))}
          </ol>

          <div className="mt-10 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <Link href="/student/signup" className="btn-student px-7 py-3.5 text-base">
              اعمل حساب طالب
            </Link>
            <Link
              href="/student/login"
              className="tap text-sm font-semibold text-emerald-800 underline-offset-4 hover:underline sm:px-2"
            >
              عندك حساب؟ ادخل من هنا
            </Link>
          </div>
          <p className="mt-4 max-w-2xl text-xs leading-6 text-ink-muted">
            الصور من النسخة المنشورة نفسها بحساب طالب حقيقي، واللي لسه مش شغال بنقول عليه إنه مش شغال.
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
