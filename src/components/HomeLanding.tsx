"use client";

import Link from "next/link";
import AppShowcase from "@/components/AppShowcase";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  Gauge,
  LineChart,
  ListChecks,
  QrCode,
  ScanLine,
  Sparkles,
  Wallet,
} from "lucide-react";

const CAPABILITIES = [
  {
    icon: Bot,
    title: "تصحيح ذكي للورق بخط اليد",
    description: "يقرأ حل الطالب ويقارنه بنموذج إجابتك سؤالًا بسؤال، ويكتب الدرجة والتعليق.",
    outcome: "بدل ساعتين تصحيح، دقائق مراجعة.",
  },
  {
    icon: ClipboardCheck,
    title: "مراجعة على شاشة واحدة",
    description: "ورقة الطالب بجوار الأسئلة ودرجاتها، تعدّل أي درجة أو تعليق قبل الاعتماد.",
    outcome: "أنت صاحب القرار النهائي في كل درجة.",
  },
  {
    icon: QrCode,
    title: "حضور بالـ QR",
    description: "امسح كود الطالب عند الدخول فيظهر الحضور، وحالة سداد الشهر، في نفس اللحظة.",
    outcome: "لا كشك في باب السنتر ولا ورق حضور.",
  },
  {
    icon: Wallet,
    title: "متابعة الاشتراكات الشهرية",
    description: "سداد كامل أو جزئي أو متأخر لكل طالب ولكل شهر، مع إجمالي تحصيل الشهر.",
    outcome: "تعرف متأخراتك في نظرة واحدة.",
  },
  {
    icon: ListChecks,
    title: "بوابة الطالب بالكود",
    description: "الطالب يسلّم واجبه بصور أو PDF بكوده فقط، بدون إنشاء حساب، وتظهر له نتيجة الكويز.",
    outcome: "تسليم من الموبايل في أقل من دقيقة.",
  },
  {
    icon: Gauge,
    title: "مولد الامتحانات ونماذج الإجابة",
    description: "من نص أو صورة امتحان، يولّد النظام عدة نماذج ونموذج إجابة جاهزًا للطباعة.",
    outcome: "امتحان كامل بدون كتابة سؤال واحد.",
  },
];

const MEASURES = [
  { value: "٤ أدوار", label: "مدرس ومساعد ومصحح واستقبال، لكل دوره وصلاحياته" },
  { value: "٣ حاويات", label: "أوراق الإجابات خاصة، تُقرأ بروابط موقّتة فقط" },
  { value: "٠ ورق", label: "حضور واشتراكات وتقارير على النظام نفسه" },
];

const STEPS = [
  { icon: FileUp, title: "الطالب يسلّم", description: "يدخل كوده ويرفع صور الحل من الموبايل." },
  { icon: ScanLine, title: "النظام يصحّح", description: "يستخرج الأسئلة ويقارنها بنموذج الإجابة." },
  { icon: ClipboardCheck, title: "أنت تراجع", description: "تعدّل أي درجة أو تعليق في ثوانٍ." },
  { icon: CheckCircle2, title: "تعتمد وتُرسل", description: "يُحفظ ملف PDF نهائي وتُسجّل النتيجة." },
];

const reveal: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

export default function HomeLanding() {
  const reduceMotion = useReducedMotion();
  const initial = reduceMotion ? "visible" : "hidden";

  return (
    <main>
      {/* ============ الهيرو ============ */}
      <section className="aurora relative isolate overflow-hidden border-b border-line/70">
        <div className="mx-auto max-w-page px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20">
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
              منصة للمدرسين والسناتر في مصر
            </motion.span>

            <motion.h1
              variants={reveal}
              className="mt-6 text-balance text-3xl font-bold leading-[1.25] text-ink sm:text-5xl sm:leading-[1.2]"
            >
              صحّح الواجبات والامتحانات في دقائق
              <span className="mt-2 block bg-gradient-to-l from-sky-600 to-cyan-500 bg-clip-text text-transparent">
                وأمسك سنترك من شاشة واحدة
              </span>
            </motion.h1>

            <motion.p variants={reveal} className="mx-auto mt-5 max-w-2xl text-base leading-8 text-ink-soft sm:text-lg">
              منصة واحدة تدير لك التصحيح بخط اليد، والحضور والغياب، ومتابعة الاشتراكات الشهرية،
              في مكان واحد بسيط يوفّر وقتك ووقت مساعديك.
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
                href="/submit"
                className="btn-secondary w-full px-7 py-3.5 text-base transition-transform duration-200 hover:-translate-y-0.5 sm:w-auto"
              >
                تسليم واجب (للطلاب)
              </Link>
            </motion.div>

            <motion.p variants={reveal} className="mt-4 text-sm font-semibold text-ink-soft">
              أول أسبوع مجاني بالكامل · بدون بطاقة · ولا يُسحب أي مبلغ
            </motion.p>
            <motion.p variants={reveal} className="mt-1.5 text-xs leading-6 text-ink-muted">
              للاستمرار بعد الأسبوع، كلّمنا على واتساب ونتفق معاك. مفيش سعر مسحوب تلقائيًا.
            </motion.p>

            <motion.ul
              variants={reveal}
              className="mt-9 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-semibold text-ink-muted"
            >
              <li className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-sky-600" aria-hidden="true" /> تصحيح ذكي</li>
              <li className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-sky-600" aria-hidden="true" /> حضور بالـ QR</li>
              <li className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-sky-600" aria-hidden="true" /> اشتراكات شهرية</li>
              <li className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-sky-600" aria-hidden="true" /> تقارير جاهزة</li>
            </motion.ul>
          </motion.div>
        </div>
      </section>

      {/* ============ ما تحصل عليه ============ */}
      <section id="features" className="scroll-mt-24">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">ما تحصل عليه</p>
            <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-3xl">
              كل ما يحتاجه السنتر، مبني على ما تفعله فعلًا كل يوم
            </h2>
            <p className="mt-3 text-ink-muted">
              لا ميزات على الورق: كل واحدة هنا تعمل داخل النظام اليوم.
            </p>
          </motion.div>

          <motion.div
            className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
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
                  className="card group relative overflow-hidden p-6 transition-all duration-200 hover:-translate-y-1 hover:shadow-pop"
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

          <motion.dl
            className="mt-8 grid gap-4 rounded-card border border-line/80 bg-white/70 p-6 sm:grid-cols-3"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.3 }}
            variants={reveal}
          >
            {MEASURES.map((m) => (
              <div key={m.label}>
                <dt className="text-xl font-bold text-ink">{m.value}</dt>
                <dd className="mt-1 text-xs leading-6 text-ink-muted">{m.label}</dd>
              </div>
            ))}
          </motion.dl>
        </div>
      </section>

      <AppShowcase />

      {/* ============ كيف يعمل ============ */}
      <section id="how-it-works" className="scroll-mt-24 border-y border-line/70 bg-white">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">كيف يعمل</p>
            <h2 className="mt-3 text-2xl font-bold text-ink sm:text-3xl">أربع خطوات من التسليم إلى النتيجة</h2>
          </motion.div>

          <motion.ol
            className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.08 } } }}
          >
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <motion.li key={step.title} variants={reveal} className="relative rounded-card bg-surface-muted p-5">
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

          <p className="mt-8 flex items-start gap-2 text-xs leading-6 text-ink-muted">
            <LineChart size={15} className="mt-0.5 shrink-0 text-sky-600" aria-hidden="true" />
            وبعد الاعتماد تظهر الدرجات في التقارير الشهرية وتحليل نقاط الضعف، فتقرأ أين يتعثر الطلاب قبل الحصة القادمة.
          </p>
        </div>
      </section>

      {/* ============ الإغلاق ============ */}
      <motion.section
        initial={initial}
        whileInView="visible"
        viewport={{ once: true, amount: 0.4 }}
        variants={reveal}
      >
        <div className="mx-auto max-w-page px-4 py-16 text-center sm:px-6 sm:py-20">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">جاهز توفّر ساعات التصحيح؟</h2>
          <p className="mt-3 text-ink-muted">أنشئ حسابك وجرّب النظام على أول مجموعة لديك، أسبوعًا كاملًا مجانًا.</p>
          <Link
            href="/signup"
            className="btn-primary mt-7 px-7 py-3.5 text-base shadow-glow transition-transform duration-200 hover:-translate-y-0.5"
          >
            جرّب أسبوعًا كاملًا مجانًا
          </Link>
          <p className="mt-3 text-xs text-ink-muted">
            بدون بطاقة ولا بيانات دفع · للاستمرار بعد الأسبوع كلّمنا على واتساب
          </p>
        </div>
      </motion.section>
    </main>
  );
}
