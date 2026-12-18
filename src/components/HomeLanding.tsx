"use client";

import Link from "next/link";
import Image from "next/image";
import AppShowcase from "@/components/AppShowcase";
import ShotFrame, { type Shot } from "@/components/ShotFrame";
import LandingFaq from "@/components/LandingFaq";
import { whatsappHref } from "@/lib/wa-link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import {
  ArrowLeft,
  BarChart3,
  BookOpenCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  FileUp,
  LayoutDashboard,
  ListChecks,
  MessageCircle,
  QrCode,
  Receipt,
  Repeat2,
  RotateCcw,
  ScanLine,
  Sparkles,
  Sunrise,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";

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

const TRUST = ["أسبوع كامل مجاني", "من غير بطاقة", "بيشتغل من الموبايل"];

const EXAM_SHOT: Shot = {
  src: "/showcase/exam-generator.png",
  width: 1280,
  height: 698,
  label: "مولّد الامتحانات · نظملي",
  alt: "شاشة مولّد الامتحانات بتلات نماذج وسطر الفحص الحسابي للأسئلة",
};

const STUDENT_SHOTS: { shot: Shot; title: string; caption: string }[] = [
  {
    shot: {
      src: "/showcase/student-home.png",
      width: 865,
      height: 560,
      label: "شاشة الطالب · نظملي",
      alt: "الصفحة الرئيسية لحساب طالب: أقسامه ودرجاته",
    },
    title: "شاشته من أول ما يعمل حسابه",
    caption: "ستة أقسام واضحة، ومتوسط درجاته وأفضل نتيجة، وكل حاجة بنقرة واحدة.",
  },
  {
    shot: {
      src: "/showcase/student-today.png",
      width: 865,
      height: 704,
      label: "النهاردة · نظملي",
      alt: "شاشة النهاردة عند الطالب: أسئلة محتاجة مراجعة وسؤال من درس قديم",
    },
    title: "النهاردة: إيه اللي محتاج يذاكره فعلًا",
    caption: "النظام بيقول له 17 سؤالًا محتاجين مراجعة، ويرجّعه للدرس اللي بيتلخبط فيه، مش بس النتيجة.",
  },
  {
    shot: {
      src: "/showcase/student-quiz.png",
      width: 668,
      height: 610,
      label: "نتيجة كويز · نظملي",
      alt: "شاشة نتيجة كويز عند الطالب مع مراجعة الإجابات والإجابة الصح معلّمة",
    },
    title: "كويز على أي درس، ونتيجته في ثانية",
    caption: "40% و«2 من 5 إجابة اختيار من متعدد»، والإجابة الصح معلّمة بالشرح، والأخطاء تدخل جدول المراجعة لوحدها.",
  },
];

const TEACHER_BOXES = [
  { icon: LayoutDashboard, title: "لوحة اليوم", caption: "طلابه النشطون، وأوراق بانتظار مراجعته، ومتوسط آخر امتحان، وتحصيل الشهر، في شاشة واحدة." },
  { icon: Users, title: "الطلاب والاشتراكات", caption: "كل طالب وكوده واشتراكه وحضوره في صف واحد، مع استيراد القائمة من Excel أو CSV." },
  { icon: QrCode, title: "الحضور بالكود", caption: "يمسح كود الطالب عند الدخول، فيظهر حضوره وحالة سداد الشهر في نفس اللحظة." },
  { icon: ClipboardCheck, title: "التصحيح والاعتماد", caption: "الورقة تتصحح سؤالًا بسؤال، ويعدّل أي درجة أو تعليق قبل ما يعتمدها." },
  { icon: Receipt, title: "طلبات الدفع", caption: "يطلب المبلغ، الطالب يحوّل ويرفع صورة التحويل، وهو يراجع ويأكد الاستلام." },
  { icon: FileCheck2, title: "تقارير الشهر", caption: "تقرير لكل طالب: حضوره وغيابه وأحدث ورقة إجابة، جاهز للطباعة." },
  { icon: BarChart3, title: "تحليل نقاط الضعف", caption: "السؤال اللي الطلاب بيغلطوا فيه، والموضوع اللي محتاج إعادة شرح." },
  { icon: MessageCircle, title: "واتساب بضغطة", caption: "رسالة جاهزة لولي الأمر أو للطالب، للغياب أو المبلغ أو النتيجة، وهو يبعتها بنفسه." },
];

const STUDENT_BOXES = [
  { icon: UserPlus, title: "حساب لنفسه", caption: "يعمل حسابه في دقيقة، من غير كود من السنتر ولا ولي أمر." },
  { icon: Sunrise, title: "اليوم", caption: "أول ما يدخل، شاشة واحدة تقول له النهاردة عليه إيه." },
  { icon: ListChecks, title: "كويز على أي درس", caption: "يختار المادة والدرس، يجاوب في الوقت، ويشوف الدرجة والشرح في نفس اللحظة." },
  { icon: RotateCcw, title: "الأخطاء ترجع له", caption: "كل سؤال يغلط فيه يرجع له على جدول مراجعة: بعد يوم، وبعد 3 أيام، وبعد أسبوع، وبعد أسبوعين، وبعد شهر." },
  { icon: FileText, title: "مذكرته PDF وملخصها", caption: "يرفع مذكرته PDF، ويطلع له ملخص منظم للملف." },
  { icon: Sparkles, title: "أسئلة من نفس الملف", caption: "ويعمل على نفس الملف اختبار يقيس فهمه منه، بدل ما يذاكر ويقفل." },
  { icon: CalendarClock, title: "معسكر ما قبل الامتحان", caption: "يدخل مواعيد امتحاناته، ويطلع له خطة لحد الامتحان." },
  { icon: Wallet, title: "اشتراكه وإثبات التحويل", caption: "يشوف المبلغ المطلوب، يحوّل للمدرس، ويرفع صورة التحويل، ويتابع لحد ما يتأكد الاستلام." },
];

const STEPS = [
  { icon: FileUp, title: "الطالب يسلّم", description: "يرفع صور الحل من الموبايل." },
  { icon: ScanLine, title: "النظام يصحّح", description: "يستخرج الأسئلة ويقارنها بنموذج إجابتك." },
  { icon: CheckCircle2, title: "أنت تعتمد", description: "تعدّل أي درجة أو تعليق، وبعدها تظهر النتيجة." },
];

const reveal: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

const stagger = (step = 0.06): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: step } },
});

export default function HomeLanding() {
  const reduceMotion = useReducedMotion();
  const initial = reduceMotion ? "visible" : "hidden";

  return (
    <main className="pb-20 lg:pb-0">
      {/* ============ الهيرو ============ */}
      <section className="aurora grid-lines relative isolate overflow-hidden border-b border-line/70">
        <div className="mx-auto grid max-w-page items-center gap-10 px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:gap-14 lg:pb-24 lg:pt-20">
          <motion.div
            initial={initial}
            animate="visible"
            variants={stagger(reduceMotion ? 0 : 0.08)}
            className="min-w-0"
          >
            <motion.span
              variants={reveal}
              className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink-soft shadow-card"
            >
              <Sparkles size={14} aria-hidden="true" className="text-sky-600" />
              منصة للمدرس والسنتر والطالب في مصر
            </motion.span>

            <motion.h1 variants={reveal} className="display mt-6 text-ink">
              المدرس يصحّح أسرع، والسنتر يمسك اشتراكاته
              <span className="mt-1.5 block text-sky-700">والطالب يعرف غلطه فين</span>
            </motion.h1>

            <motion.p variants={reveal} className="mt-5 max-w-xl text-lead text-ink-soft">
              ورق الطلبة بيتصحح سؤالًا بسؤال، والحضور بالكود، واشتراك الشهر على شاشة واحدة. والطالب له
              حسابه: أخطاؤه ترجع له في وقتها، وكويز على أي درس.
            </motion.p>

            <motion.div variants={reveal} className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/signup" className="btn-primary group w-full px-6 py-3 text-base sm:w-auto">
                جرّب أسبوعًا كاملًا مجانًا
                <ArrowLeft
                  size={18}
                  aria-hidden="true"
                  className="transition-transform duration-200 ease-smooth group-hover:-translate-x-1"
                />
              </Link>
              <Link href="/student/signup" className="btn-secondary w-full px-6 py-3 text-base sm:w-auto">
                <BookOpenCheck size={18} aria-hidden="true" className="text-sky-600" />
                اعمل حساب طالب
              </Link>
            </motion.div>

            <motion.ul
              variants={reveal}
              className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-caption font-semibold text-ink-muted"
            >
              {TRUST.map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <Check size={14} aria-hidden="true" className="text-sky-600" />
                  {item}
                </li>
              ))}
            </motion.ul>
          </motion.div>

          <motion.figure
            initial={initial}
            animate="visible"
            variants={{
              hidden: { opacity: 0, y: 24 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.1 } },
            }}
            className="relative min-w-0"
          >
            <div className="panel overflow-hidden p-1.5">
              <div className="flex items-center gap-1.5 px-2.5 py-2">
                <span className="size-2 rounded-full bg-line-strong" />
                <span className="size-2 rounded-full bg-line-strong" />
                <span className="size-2 rounded-full bg-line-strong" />
                <span className="mr-auto text-[11px] font-semibold text-ink-muted">لوحة اليوم · نظملي</span>
              </div>
              <div className="relative h-[200px] overflow-hidden rounded-[0.875rem] border border-line bg-surface-muted sm:h-[280px]">
                <Image
                  src="/showcase/dashboard.png"
                  width={1440}
                  height={1000}
                  alt="شاشة لوحة اليوم في نظام نظملي"
                  className="absolute left-0 top-0 w-[165%] max-w-none"
                  sizes="(min-width: 1024px) 820px, 165vw"
                  priority
                />
              </div>
            </div>
          </motion.figure>
        </div>
      </section>

      {/* ============ تلاتة بيدخلوا على نفس النظام ============ */}
      <section id="audiences" className="scroll-mt-24 border-b border-line/70">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">تلاتة بيدخلوا على نفس النظام</p>
            <h2 className="title mt-3">وكل واحد بيشوف اللي يخصه</h2>
          </motion.div>

          <motion.div
            className="mt-8 grid gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-3"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={stagger(reduceMotion ? 0 : 0.07)}
          >
            {AUDIENCES.map((audience) => {
              const Icon = audience.icon;
              return (
                <motion.article key={audience.title} variants={reveal} className="bg-surface p-6">
                  <span className="tile-accent">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-bold text-ink">{audience.title}</h3>
                  <p className="mt-1.5 text-body text-ink-soft">{audience.description}</p>
                </motion.article>
              );
            })}
          </motion.div>
        </div>
      </section>

      {/* ============ قسم المدرس والسنتر ============ */}
      <section id="features" className="scroll-mt-24">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)] lg:gap-16">
            <motion.div
              className="lg:sticky lg:top-24 lg:self-start"
              initial={initial}
              whileInView="visible"
              viewport={{ once: true, amount: 0.3 }}
              variants={reveal}
            >
              <p className="eyebrow">للمدرس والسنتر</p>
              <h2 className="title mt-3">شغله هو كمان، من أول أسبوع في الشهر</h2>
              <p className="mt-3 text-body text-ink-soft">
                كل حاجة تحت دي بتشتغل على بياناته هو، من شاشة واحدة، ومن غير دفاتر.
              </p>
              <Link href="/signup" className="link-quiet mt-5">
                ابدأ الأسبوع المجاني
                <ArrowLeft size={15} aria-hidden="true" />
              </Link>
            </motion.div>

            <motion.div
              className="grid gap-x-10 sm:grid-cols-2"
              initial={initial}
              whileInView="visible"
              viewport={{ once: true, amount: 0.1 }}
              variants={stagger(reduceMotion ? 0 : 0.05)}
            >
              {TEACHER_BOXES.map((box) => {
                const Icon = box.icon;
                return (
                  <motion.article
                    key={box.title}
                    variants={reveal}
                    className="flex items-start gap-3.5 border-t border-line py-4"
                  >
                    <span className="tile">
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[0.95rem] font-bold text-ink">{box.title}</h3>
                      <p className="mt-1 text-caption leading-7 text-ink-soft">{box.caption}</p>
                    </div>
                  </motion.article>
                );
              })}
            </motion.div>
          </div>

          <div className="mt-14">
            <ShotFrame
              shot={EXAM_SHOT}
              title="مولّد الامتحانات: تلات نماذج في نفس اللحظة"
              caption="نفس المادة، تلات نماذج (أ، ب، ج) بأرقام مختلفة، وسطر فحص بيقول له كل سؤال: عدّى الحساب، ولا محتاج شرح، ولا مستبعد — قبل الطباعة."
              sizes="(min-width: 1280px) 1120px, 100vw"
              fade
            />
          </div>
        </div>
      </section>

      <AppShowcase />

      {/* ============ قسم الطالب ============ */}
      <section id="students" className="scroll-mt-24 border-y border-line bg-surface-muted">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-24">
          <motion.div
            className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <div className="max-w-2xl">
              <p className="eyebrow">قسم الطالب</p>
              <h2 className="title mt-3">شاشته هو، من أول ما يعمل حسابه</h2>
              <p className="mt-3 text-body text-ink-soft">
                كل حاجة تحت دي شغالة النهاردة على حسابه، من غير كود من السنتر ولا ولي أمر.
              </p>
            </div>
          </motion.div>

          <div className="-mx-4 mt-10 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            <div className="flex snap-x snap-mandatory gap-5">
              {STUDENT_SHOTS.map((item) => (
                <ShotFrame
                  key={item.shot.src}
                  shot={item.shot}
                  title={item.title}
                  caption={item.caption}
                  sizes="(min-width: 1024px) 384px, (min-width: 640px) 420px, 78vw"
                  className="w-[78vw] shrink-0 snap-start sm:w-[420px] lg:w-[384px]"
                />
              ))}
            </div>
          </div>

          <motion.div
            className="mt-10 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-4"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.1 }}
            variants={stagger(reduceMotion ? 0 : 0.04)}
          >
            {STUDENT_BOXES.map((box) => {
              const Icon = box.icon;
              return (
                <motion.article key={box.title} variants={reveal} className="min-w-0">
                  <span className="tile-accent">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 text-[0.95rem] font-bold text-ink">{box.title}</h3>
                  <p className="mt-1 text-caption leading-7 text-ink-soft">{box.caption}</p>
                </motion.article>
              );
            })}
          </motion.div>

          <div className="mt-10 flex flex-col items-stretch gap-3 border-t border-line pt-8 sm:flex-row sm:items-center">
            <Link href="/student/signup" className="btn-student px-6 py-3 text-base">
              اعمل حساب طالب
            </Link>
            <Link href="/student/login" className="link-quiet sm:px-2">
              عندك حساب؟ ادخل من هنا
            </Link>
          </div>
        </div>
      </section>

      {/* ============ كيف يعمل ============ */}
      <section id="how-it-works" className="scroll-mt-24">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-24">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">إزاي بيشتغل</p>
            <h2 className="title mt-3">من التسليم للنتيجة في تلات خطوات</h2>
          </motion.div>

          <motion.ol
            className="mt-9 grid gap-6 sm:grid-cols-3 sm:gap-8"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={stagger(reduceMotion ? 0 : 0.07)}
          >
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <motion.li key={step.title} variants={reveal} className="border-t border-line pt-5">
                  <div className="flex items-center justify-between">
                    <span className="font-latin text-sm font-bold text-ink-muted">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <Icon size={19} className="text-sky-600" aria-hidden="true" />
                  </div>
                  <h3 className="mt-3 text-[0.95rem] font-bold text-ink">{step.title}</h3>
                  <p className="mt-1 text-caption leading-7 text-ink-soft">{step.description}</p>
                </motion.li>
              );
            })}
          </motion.ol>
        </div>
      </section>

      <LandingFaq />

      {/* ============ الإغلاق ============ */}
      <motion.section
        className="aurora relative isolate overflow-hidden border-t border-line/70 bg-surface"
        initial={initial}
        whileInView="visible"
        viewport={{ once: true, amount: 0.4 }}
        variants={reveal}
      >
        <div className="mx-auto max-w-page px-4 py-16 text-center sm:px-6 sm:py-20">
          <h2 className="title mx-auto max-w-xl">جرّبه على أول مجموعة عندك</h2>
          <p className="mx-auto mt-3 max-w-md text-body text-ink-soft">
            أسبوع كامل على حسابك، وبعديه تكمّل لو عجبك.
          </p>
          <Link href="/signup" className="btn-primary mt-7 px-6 py-3 text-base">
            جرّب أسبوعًا كاملًا مجانًا
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
          <p className="mt-5">
            <Link
              href={whatsappHref("teacher")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm font-semibold text-ink-soft underline-offset-4 hover:text-sky-800 hover:underline"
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
