"use client";

import Link from "next/link";
import Image from "next/image";
import AppShowcase from "@/components/AppShowcase";
import ShotFrame, { type Shot } from "@/components/ShotFrame";
import LandingFaq from "@/components/LandingFaq";
import PricingSection from "@/components/PricingSection";
import Credibility from "@/components/Credibility";
import { whatsappHref } from "@/lib/wa-link";
import { TEACHER_PLANS, STUDENT_PLANS, TEACHER_PLAN_NOTE, STUDENT_PLAN_NOTE } from "@/lib/plans";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import ExplainerVideo from "@/components/ExplainerVideo";
import {
  ArrowLeft,
  BarChart3,
  BookOpenCheck,
  CalendarClock,
  Check,
  ClipboardCheck,
  FileStack,
  FileText,
  MessageCircle,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";

const TRUST = [
  "أسبوع تجريبي كامل بكل المميزات",
  "إعداد الحساب في دقيقتين بدون تعقيد",
  "يعمل على أي موبايل أو كمبيوتر بدون تحميل تطبيقات",
];

/**
 * مراجع المحتوى العلمي. كل وصف بيقول المرجع نفسه بيصدر إيه، مش إن المنصة
 * معتمدة منه. ولوجو الوزارة هو اللوجو الرسمي اللي عندنا؛ التلاتة التانية
 * بأسمائها لحد ما نجيب علامة رسمية نظيفة لكل واحد.
 */
const CONTENT_REFERENCES = [
  {
    name: "وزارة التربية والتعليم والتعليم الفني",
    caption: "مناهج ومقررات دراسية رسمية",
    mark: "/references/ministry.jpg",
    width: 400,
    height: 399,
  },
  {
    name: "بنك المعرفة المصري",
    caption: "مصادر تعليمية وتقييم حديث",
    mark: "/references/knowledge-bank.jpg",
    width: 517,
    height: 385,
  },
  {
    name: "المركز القومي للامتحانات والتقويم التربوي",
    caption: "مواصفات الورقة الامتحانية",
    mark: "/references/ncees.jpg",
    width: 421,
    height: 394,
  },
  {
    name: "بوابة التعليم الإلكتروني",
    caption: "الكتب الدراسية الرسمية",
    mark: "/references/econtent.jpg",
    width: 320,
    height: 320,
  },
] as const;

const TEACHER_FEATURES = [
  {
    icon: ClipboardCheck,
    title: "تصحيح آلي بدقة المدرس",
    body: "ارفع صور أوراق الطلاب، والنظام يصححها بناءً على نموذج إجابتك، يضع العلامات والدرجات على الورقة، وينتظر اعتمادك النهائي قبل النشر.",
  },
  {
    icon: QrCode,
    title: "استقبال وحضور في ثانيتين",
    body: "امسح كود الطالب على الباب ليتسجل حضوره وتظهر حالة اشتراكه الشهري فوراً أمام الاستقبال — لا مزيد من التهرب من الدفع أو زحمة الدخول.",
  },
  {
    icon: FileStack,
    title: "مولّد امتحانات بـ 3 نماذج (أ، ب، ج)",
    body: "أنشئ 3 نماذج مختلفة لنفس الامتحان بأرقام متغيرة وفحص حسابي تلقائي لمنع الغش بين الطلاب في القاعة.",
  },
  {
    icon: BarChart3,
    title: "تحليل نقاط الضعف بالذكاء الاصطناعي",
    body: "اعرف فوراً إيه السؤال اللي أغلب طلابك غلطوا فيه، وإيه الدرس اللي محتاج إعادة شرح الحصة الجاية.",
  },
  {
    icon: MessageCircle,
    title: "متابعة أولياء الأمور بضغطة زر",
    body: "بعد الاعتماد، بضغطة واحدة تفتحلك رسالة واتساب جاهزة فيها ملف الإجابة ودرجة الطالب، تبعتها لولي الأمر من موبايلك.",
  },
];

const STUDENT_FEATURES = [
  {
    icon: RotateCcw,
    title: "جدول مراجعة ذكي للأخطاء",
    body: "أي سؤال الطالب يغلط فيه في الامتحان بيرجعله تلقائياً للمراجعة (بعد يوم، 3 أيام، أسبوع، وشهر) لحد ما يتقنه تماماً.",
  },
  {
    icon: FileText,
    title: "مذاكرة تفاعلية من مذكرتك",
    body: "الطالب يقدر يرفع ملف المذكرة PDF ليحصل على ملخص منظم واختبار فوري يقيس فهمه من نفس الملف.",
  },
  {
    icon: CalendarClock,
    title: "خطة إنقاذ ما قبل الامتحان",
    body: "يدخل مواعيد امتحاناته، والنظام يرتبله جدول مذاكرة ومراجعة يومي لحد يوم اللجنة.",
  },
];

const SAFETY = [
  {
    icon: ShieldCheck,
    title: "خصوصية تامة",
    body: "أسئلتك، نماذج إجاباتك، وبيانات طلابك مملوكة ليك وحدك؛ مش بنشاركها ومش بنستخدمها لأي غرض خارج حسابك. الاتصال كله مشفّر بـHTTPS، وكلمات السر متخزّنة مشفّرة، وكل حساب معزول عن التاني بصلاحيات على مستوى الصفوف، والتخزين نفسه مشفّر عند مزوّد الخدمة.",
  },
  {
    icon: Users,
    title: "صلاحيات محكمة لفريقك",
    body: "حدد بدقة ما يراه كل فرد في فريقك (الاستقبال يشوف الحضور فقط، المصحح يراجع الأوراق فقط، والاعتماد النهائي ليك إنت).",
  },
];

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
      height: 370,
      label: "مراجعة كويز · نظملي",
      alt: "مراجعة إجابات كويز عند الطالب: الإجابة الصح معلّمة وتحتها الشرح",
    },
    title: "كويز على أي درس، وتصحيحه معاه في نفس الشاشة",
    caption: "الإجابة الصح معلّمة على السؤال، وتحتها الشرح: ليه صح. والغلط بيرجع لجدول المراجعة لوحده.",
  },
];

const reveal: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

const stagger = (step = 0.06): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: step } },
});

export default function HomeLanding({ disabledPlans = [] }: { disabledPlans?: string[] }) {
  const reduceMotion = useReducedMotion();
  const initial = reduceMotion ? "visible" : "hidden";
  const teacherWa = whatsappHref("teacher");
  const studentWa = whatsappHref("student");

  return (
    <main className="pb-20 lg:pb-0">
      {/* ============ الهيرو ============ */}
      <section className="aurora grid-lines relative isolate overflow-hidden border-b border-line/70">
        <div className="mx-auto grid max-w-page items-center gap-10 px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] lg:gap-14 lg:pb-24 lg:pt-20">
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
              نظام متكامل للمدرس والسنتر والطالب في مصر
            </motion.span>

            <motion.h1 variants={reveal} className="display mt-6 text-ink">
              أدر سنترك وصحّح أوراق مئات الطلاب في دقائق
              <span className="mt-1.5 block text-sky-700">من غير سهر ولا دفاتر</span>
            </motion.h1>

            <motion.p variants={reveal} className="mt-5 max-w-xl text-lead text-ink-soft">
              نظام متكامل للمدرس والسنتر والطالب في مصر: تصحيح آلي بالذكاء الاصطناعي سؤالاً بسؤال،
              حضور بالكود، وتحصيل الاشتراكات على شاشة واحدة — مع حساب خاص لكل طالب يراجع فيه أخطاءه
              تلقائياً.
            </motion.p>

            <motion.div variants={reveal} className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/signup" className="btn-primary group w-full px-7 py-3.5 text-[1.0625rem] font-extrabold shadow-accent ring-1 ring-sky-700/15 sm:w-auto">
                جرّب أسبوعًا كاملًا مجانًا — من غير بطاقة بنكية
                <ArrowLeft
                  size={18}
                  aria-hidden="true"
                  className="transition-transform duration-200 ease-smooth group-hover:-translate-x-1"
                />
              </Link>
              <Link href="/student/signup" className="btn-ghost w-full px-4 py-3 text-sm font-semibold sm:w-auto">
                <BookOpenCheck size={18} aria-hidden="true" className="text-sky-600" />
                اعمل حساب طالب
              </Link>
            </motion.div>

            <motion.ul
              variants={reveal}
              className="mt-6 flex flex-col gap-2 text-caption font-semibold text-ink-muted"
            >
              {TRUST.map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <Check size={14} aria-hidden="true" className="mt-1 shrink-0 text-sky-600" />
                  <span>{item}</span>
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
              {/* اللوحة كاملة بعرض العمود: مفيش كارت مقصوص ولا نص متقطوع في أي عرض. */}
              <div className="overflow-hidden rounded-[0.875rem] border border-line bg-surface-muted">
                <Image
                  src="/showcase/dashboard.png"
                  width={504}
                  height={460}
                  alt="شاشة لوحة اليوم في نظام نظملي"
                  className="block h-auto w-full"
                  sizes="(min-width: 1024px) 560px, 100vw"
                  priority
                />
              </div>
            </div>
          </motion.figure>
        </div>
      </section>

      {/* ============ الفيديو التوضيحي: أول حاجة الزائر يشوفها بعد المقدمة ============ */}
      <section id="explainer" className="scroll-mt-24 border-b border-line/70 bg-surface">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6 sm:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-caption font-bold uppercase tracking-[0.18em] text-sky-700">شوف النظام شغال</p>
            <h2 className="mt-3 text-balance text-2xl font-extrabold text-ink sm:text-3xl">
              من ورقة الطالب للدرجة، في نصف دقيقة
            </h2>
          </div>
          <div className="mx-auto mt-8 max-w-4xl">
            <ExplainerVideo />
          </div>
          <p className="mx-auto mt-4 max-w-3xl text-center text-caption leading-7 text-ink-soft">
            الفيديو من النظام نفسه، بكل شاشاته. شغّل الصوت لو حابب تسمع الشرح، أو سيبها مكتومة
            والكابشنز مكتوبة جوه الفيديو.
          </p>
        </div>
      </section>

      {/* ============ للمدرس والسنتر ============ */}
      <section id="features" className="scroll-mt-24 border-b border-line/70">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-24">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">للمدرس والسنتر</p>
            <h2 className="title mt-3">ودّع فوضى الورق، ووفّر تكلفة الساعات الطويلة في التصحيح</h2>
            <p className="mt-3 text-body text-ink-soft">
              كل أدوات إدارة الحصة والمجموعة مصممة لتعمل بضغطة زر واحدة:
            </p>
          </motion.div>

          <motion.div
            className="mt-9 grid gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-2 lg:grid-cols-3"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.1 }}
            variants={stagger(reduceMotion ? 0 : 0.05)}
          >
            {TEACHER_FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <motion.article key={item.title} variants={reveal} className="bg-surface p-6">
                  <span className="tile-accent">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[0.95rem] font-bold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-caption leading-7 text-ink-soft">{item.body}</p>
                </motion.article>
              );
            })}
            <motion.article variants={reveal} className="flex flex-col bg-surface p-6">
              <span className="tile-accent">
                <Sparkles size={19} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-[0.95rem] font-bold text-ink">كل ده على حساب واحد</h3>
              <p className="mt-1.5 text-caption leading-7 text-ink-soft">
                كل ده على نفس بيانات حسابك، ومن غير أي برنامج تاني تثبته على جهاز السنتر.
              </p>
              <Link href="/signup" className="link-quiet mt-4">
                ابدأ الأسبوع المجاني
                <ArrowLeft size={15} aria-hidden="true" />
              </Link>
            </motion.article>
          </motion.div>


          {/* مراجع المحتوى: المرجع ووصفه، مش ختم اعتماد. */}
          <motion.section
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.3 }}
            variants={reveal}
            className="mt-10 rounded-panel border border-line bg-surface px-5 py-7"
            aria-label="مراجع المحتوى العلمي"
          >
            <h2 className="text-center text-sm font-bold text-ink">
              المحتوى العلمي والامتحانات مبنية وفق مراجع ومواصفات:
            </h2>
            <ul className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-4">
              {CONTENT_REFERENCES.map((ref) => (
                <li key={ref.name} className="flex flex-col items-center text-center">
                  {/* الترويسة: أربع بلاكات بنفس الارتفاع، والعرض على نسبة العلامة
                      نفسها، وخلفية بيضاء عشان علامة الوزارة الغامقة ماتقعش غلط
                      جنب التلاتة الفاتحة. مفيش فلتر ولا تكبير فوق المصدر. */}
                  <span className="flex h-16 w-full items-center justify-center rounded-xl bg-white px-2 py-2 sm:h-20">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ref.mark}
                      alt={ref.name}
                      width={ref.width}
                      height={ref.height}
                      loading="lazy"
                      decoding="async"
                      className="max-h-full w-auto object-contain"
                    />
                  </span>
                  <p className="mt-2 text-[13px] font-bold leading-6 text-ink">{ref.name}</p>
                  <p className="mt-1 text-xs leading-6 text-ink-muted">{ref.caption}</p>
                </li>
              ))}
            </ul>
            <p className="mt-6 border-t border-line pt-4 text-center text-[11px] leading-6 text-ink-muted">
              المنصة نظام مستقل لإدارة العملية التعليمية، وتعتمد في بنوك أسئلتها ومواصفاتها على المقررات
              والمراجع الرسمية المعتمدة في جمهورية مصر العربية.
            </p>
          </motion.section>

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
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">قسم الطالب</p>
            <h2 className="title mt-3">ميزة تنافسية لطلابك: تطبيق مذاكرة ذكي باسمك</h2>
            <p className="mt-3 text-body text-ink-soft">
              الطالب مش مجرد رقم في كشف الحضور؛ بنقدمله تجربة تخليه متمسك بمجموعتك:
            </p>
          </motion.div>

          <motion.div
            className="mt-8 grid gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-3"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={stagger(reduceMotion ? 0 : 0.07)}
          >
            {STUDENT_FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <motion.article key={item.title} variants={reveal} className="bg-surface p-6">
                  <span className="tile-accent">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[0.95rem] font-bold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-caption leading-7 text-ink-soft">{item.body}</p>
                </motion.article>
              );
            })}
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

      {/* ============ أمان البيانات ============ */}
      <section id="security" className="scroll-mt-24">
        <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-24">
          <motion.div
            className="max-w-2xl"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={reveal}
          >
            <p className="eyebrow">بياناتك</p>
            <h2 className="title mt-3">أمان بياناتك ومذكراتك خط أحمر</h2>
          </motion.div>

          <motion.div
            className="mt-8 grid gap-4 sm:grid-cols-2"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={stagger(reduceMotion ? 0 : 0.07)}
          >
            {SAFETY.map((item) => {
              const Icon = item.icon;
              return (
                <motion.article key={item.title} variants={reveal} className="panel p-6">
                  <span className="tile-accent">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-bold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-body leading-7 text-ink-soft">{item.body}</p>
                </motion.article>
              );
            })}
          </motion.div>
        </div>
      </section>

      <Credibility initial={initial} />

      {/* ============ الإغلاق ============ */}
      <motion.section
        className="aurora relative isolate overflow-hidden border-y border-line/70 bg-surface"
        initial={initial}
        whileInView="visible"
        viewport={{ once: true, amount: 0.4 }}
        variants={reveal}
      >
        <div className="mx-auto max-w-page px-4 py-16 text-center sm:px-6 sm:py-20">
          <h2 className="title mx-auto max-w-xl">جاهز تنقل شغلك لمستوى تاني؟</h2>
          <p className="mx-auto mt-3 max-w-lg text-body text-ink-soft">
            إحنا لسه في أول الطريق، فأول أسبوع كامل على حسابك مجانًا، وأي حاجة محتاجها بتحصل عليها
            مننا على واتساب على طول.
          </p>
          <Link href="/signup" className="btn-primary mt-7 px-6 py-3 text-base">
            ابدأ أسبوعك المجاني الآن
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
          <p className="mx-auto mt-6 max-w-xl text-caption leading-7 text-ink-muted">
            تحتاج مساعدة في نقل بيانات طلابك من Excel؟ فريقنا هيساعدك مجاناً عبر{" "}
            <a
              href={teacherWa}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-ink-soft underline underline-offset-4 hover:text-sky-800"
            >
              واتساب
            </a>
            .
          </p>
        </div>
      </motion.section>

      <PricingSection
        id="pricing"
        eyebrow="باقات المدرسين"
        title="اختر الباقة المناسبة لحجم شغلك"
        subtitle="ابدأ بأسبوع مجاني بالكامل بدون بطاقة بنكية، وبعدها اختار النظام اللي يناسبك."
        plans={TEACHER_PLANS.filter((plan) => !disabledPlans.includes(`teacher:${plan.id}`))}
        note={TEACHER_PLAN_NOTE}
        tone="teacher"
        initial={initial}
      />

      <PricingSection
        id="pricing-students"
        eyebrow="باقات الطلاب"
        title="ذاكر بذكاء، راجع أخطاءك، واضمن الدرجة النهائية"
        subtitle="ابدأ مجاناً وجرّب بنفسك، ولما تحتاج طاقة أكبر لمذاكرتك ومذكراتك اختار الباقة اللي تناسبك."
        plans={STUDENT_PLANS.filter((plan) => !disabledPlans.includes(`student:${plan.id}`))}
        note={STUDENT_PLAN_NOTE}
        tone="student"
        muted
        initial={initial}
        footerLink={{ label: "عندك سؤال عن باقة الطلاب؟ كلّمنا على واتساب", href: studentWa }}
      />

      <LandingFaq />

    </main>
  );
}
