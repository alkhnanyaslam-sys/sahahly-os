"use client";

import Link from "next/link";
import { toArabicDigits } from "@/lib/utils";
import dynamic from "next/dynamic";
import ShotFrame, { type Shot } from "@/components/ShotFrame";
// أقسام تحت أول شاشة بتتحمل في chunks منفصلة (إصلاح أداء): حزمة اللاندنج
// الأولى كانت ~٧٠٠KB JS فالـhydration على الموبايل بيأخر استجابة الأزرار.
// الأسعار والأسئلة الشائعة بتفضل SSR للنص، والباقي client-only.
const AppShowcase = dynamic(() => import("@/components/AppShowcase"), { ssr: false });
const LandingFaq = dynamic(() => import("@/components/LandingFaq"));
const PricingSection = dynamic(() => import("@/components/PricingSection"));
const Credibility = dynamic(() => import("@/components/Credibility"), { ssr: false });
const InstallApp = dynamic(() => import("@/components/InstallApp"), { ssr: false });
import { whatsappHref } from "@/lib/wa-link";
import { teacherPlans, studentPlans, teacherPlanNote, STUDENT_PLAN_NOTE } from "@/lib/plans";
import { motion, useReducedMotion, type Variants } from "framer-motion";
const ExplainerVideo = dynamic(() => import("@/components/ExplainerVideo"), { ssr: false });
import { ArrowLeft, BookOpenCheck, GraduationCap, QrCode, Sparkles, Target, Users } from "lucide-react";

const TRUST = [
  "أسبوع تجريبي كامل بكل المميزات",
  "إعداد الحساب في دقيقتين بدون تعقيد",
  "يعمل على أي موبايل أو كمبيوتر بدون تحميل تطبيقات",
];

const TEACHER_FEATURES = [
  {
    title: "تصحيح آلي بدقة المدرس",
    body: "ارفع صور أوراق الطلاب، والنظام يصححها بناءً على نموذج إجابتك، يضع العلامات والدرجات على الورقة، وينتظر اعتمادك النهائي قبل النشر.",
  },
  {
    title: "استقبال وحضور في ثانيتين",
    body: "امسح كود الطالب على الباب ليتسجل حضوره وتظهر حالة اشتراكه الشهري فوراً أمام الاستقبال — لا مزيد من التهرب من الدفع أو زحمة الدخول.",
  },
  {
    title: "مولّد امتحانات بـ 3 نماذج (أ، ب، ج)",
    body: "أنشئ 3 نماذج مختلفة لنفس الامتحان بأرقام متغيرة وفحص حسابي تلقائي لمنع الغش بين الطلاب في القاعة.",
  },
  {
    title: "تحليل نقاط الضعف بالذكاء الاصطناعي",
    body: "اعرف فوراً إيه السؤال اللي أغلب طلابك غلطوا فيه، وإيه الدرس اللي محتاج إعادة شرح الحصة الجاية.",
  },
  {
    title: "متابعة أولياء الأمور بضغطة زر",
    body: "بعد الاعتماد، بضغطة واحدة تفتحلك رسالة واتساب جاهزة فيها ملف الإجابة ودرجة الطالب، تبعتها لولي الأمر من موبايلك.",
  },
];

const STUDENT_FEATURES = [
  {
    title: "جدول مراجعة ذكي للأخطاء",
    body: "أي سؤال الطالب يغلط فيه في الامتحان بيرجعله تلقائياً للمراجعة (بعد يوم، 3 أيام، أسبوع، وشهر) لحد ما يتقنه تماماً.",
  },
  {
    title: "مذاكرة تفاعلية من مذكرتك",
    body: "الطالب يقدر يرفع ملف المذكرة PDF ليحصل على ملخص منظم واختبار فوري يقيس فهمه من نفس الملف.",
  },
  {
    title: "خطة إنقاذ ما قبل الامتحان",
    body: "يدخل مواعيد امتحاناته، والنظام يرتبله جدول مذاكرة ومراجعة يومي لحد يوم اللجنة.",
  },
];

const SAFETY = [
  {
    title: "خصوصية تامة",
    body: "أسئلتك، نماذج إجاباتك، وبيانات طلابك مملوكة ليك وحدك؛ مش بنشاركها ومش بنستخدمها لأي غرض خارج حسابك. الاتصال كله مشفّر بـHTTPS، وكلمات السر متخزّنة مشفّرة، وكل حساب معزول عن التاني بصلاحيات على مستوى الصفوف، والتخزين نفسه مشفّر عند مزوّد الخدمة.",
  },
  {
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

export default function HomeLanding({
  disabledPlans = [],
  questionCount,
  currency = "EGP",
  trialDays = 7,
}: {
  disabledPlans?: string[];
  /** عدد الأسئلة الكلي من البنك، بيتحسب على السيرفر (كاش ٦٠ ثانية). */
  questionCount?: number;
  /** عملة الأسعار وأيام التجربة من إعدادات المنصة. */
  currency?: string;
  trialDays?: number;
}) {
  const reduceMotion = useReducedMotion();
  const initial = reduceMotion ? "visible" : "hidden";
  const teacherWa = whatsappHref("teacher");
  const studentWa = whatsappHref("student");

  return (
    <main className="pb-20 lg:pb-0">
      {/* ============ مدخل الديمو المعتمد: شرح وبدء طالب/مدرس ومسار تعلم ============ */}
      <section className="aurora grid-lines border-b border-line/70">
        <div className="mx-auto grid max-w-page items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-12">
          <motion.div
            initial={initial}
            animate="visible"
            variants={stagger(reduceMotion ? 0 : 0.08)}
            className="min-w-0"
          >
            <motion.p variants={reveal} className="eyebrow">
              نظملي — للطالب والمدرس والسنتر في مصر
            </motion.p>
            <motion.h1 variants={reveal} className="display mt-4 text-ink">
              مذاكرتك رحلة منظمة…
              <span className="mt-1.5 block text-sky-700">وفصلك كله تحت سيطرتك</span>
            </motion.h1>
            <motion.p variants={reveal} className="lead mt-4 max-w-xl">
              الطالب يعرف يذاكر إيه ويراجع غلطاته في وقتها، والمدرس يصحح ويتابع
              الحضور والاشتراكات ويرسل النتائج لأولياء الأمور من رقمه — كله في مكان واحد.
            </motion.p>

            <motion.div variants={reveal} className="mt-7 grid gap-4 sm:grid-cols-2">
              <article className="card-dense border-sky-200 bg-sky-50 p-5">
                <p className="flex items-center gap-2 font-extrabold text-ink">
                  <GraduationCap size={20} aria-hidden="true" className="text-sky-600" />
                  أنا طالب
                </p>
                <ul className="mt-2 space-y-1.5 text-caption leading-7 text-ink-soft">
                  <li className="flex gap-1.5"><Target size={14} aria-hidden="true" className="mt-1.5 shrink-0 text-teal-600" />موادك كلها مفتوحة حسب صفك ونظامك وشعبتك.</li>
                  <li className="flex gap-1.5"><BookOpenCheck size={14} aria-hidden="true" className="mt-1.5 shrink-0 text-teal-600" />بنك أسئلة وكويزات ومراجعة أخطاء ومساعد مذاكرة.</li>
                </ul>
                <Link href="/student/signup" className="btn-primary mt-4 w-full justify-center px-5 py-3">
                  ابدأ كطالب
                  <ArrowLeft size={16} aria-hidden="true" />
                </Link>
              </article>
              <article className="card-dense p-5" style={{ borderColor: "var(--violet-soft)", backgroundColor: "var(--violet-soft)" }}>
                <p className="flex items-center gap-2 font-extrabold text-ink">
                  <Users size={20} aria-hidden="true" style={{ color: "var(--violet)" }} />
                  أنا مدرس أو سنتر
                </p>
                <ul className="mt-2 space-y-1.5 text-caption leading-7 text-ink-soft">
                  <li className="flex gap-1.5"><BookOpenCheck size={14} aria-hidden="true" className="mt-1.5 shrink-0 text-teal-600" />مجموعات وحضور QR وتصحيح خط يد باعتمادك.</li>
                  <li className="flex gap-1.5"><QrCode size={14} aria-hidden="true" className="mt-1.5 shrink-0 text-teal-600" />نتائج أولياء الأمور من رقم الواتساب بتاعك أنت.</li>
                </ul>
                <Link href="/signup" className="btn-teal mt-4 w-full justify-center px-5 py-3">
                  ابدأ كمدرس
                  <ArrowLeft size={16} aria-hidden="true" />
                </Link>
              </article>
            </motion.div>

            <motion.ul
              variants={reveal}
              className="mt-6 max-w-xl space-y-1 border-t border-line pt-4 text-caption font-semibold leading-7 text-ink-muted"
            >
              {questionCount ? (
                <li className="text-ink-soft">
                  بنك الأسئلة فيه أكتر من {toArabicDigits(questionCount)} سؤال
                  بإجابات وشرح، وبيزيد كل يوم
                </li>
              ) : null}
              {TRUST.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </motion.ul>
          </motion.div>

          {/* مسار التعلم بالمستكشف — نفس لغة الديمو المعتمد، بلا رسم فصل قديم */}
          <motion.figure
            initial={initial}
            animate="visible"
            variants={{
              hidden: { opacity: 0, y: 24 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.1 } },
            }}
            className="relative min-w-0 overflow-hidden rounded-card p-5 text-white sm:p-6"
            style={{
              background:
                "radial-gradient(26rem 16rem at 85% -4rem, rgba(37,99,235,.45), transparent 65%), radial-gradient(20rem 14rem at 8% 112%, rgba(13,148,136,.4), transparent 65%), #0B1F3A",
            }}
            aria-label="مسار تعلم نظملي: موادي، بنك الأسئلة، أخطائي، مساعد المذاكرة، جولة امتحان"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="font-extrabold">رحلة الطالب في نظملي</p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold ring-1 ring-inset ring-white/20">
                <Sparkles size={13} aria-hidden="true" />
                خطوة بخطوة
              </span>
            </div>
            <div className="relative mt-4 h-64 sm:h-72" aria-hidden="true">
              <svg viewBox="0 0 100 90" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                <path
                  d="M86 80 C 72 72, 58 68, 66 56 C 74 45, 90 42, 82 31 C 74 21, 52 22, 58 12 C 62 5, 44 4, 34 8"
                  fill="none"
                  stroke="rgba(255,255,255,.45)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeDasharray="0.1 4.5"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <svg viewBox="0 0 48 48" className="anim-float absolute h-16 w-16 -translate-x-1/2 -translate-y-full" style={{ left: "66%", top: "56%" }}>
                <circle cx="24" cy="17" r="8" fill="#F2C49B" />
                <path d="M12 15 Q24 4 36 15 L38 18 Q24 13 10 18 Z" fill="#12325E" />
                <rect x="15" y="24" width="18" height="14" rx="5" fill="#0E7C86" />
                <rect x="30" y="25" width="7" height="11" rx="3" fill="#7C6BD9" />
                <circle cx="21" cy="30" r="3.4" fill="#FFF7E8" stroke="#0B1F3A" strokeWidth="1.4" />
                <path d="M21 27.6 L22.4 30 L21 32.4 L19.6 30 Z" fill="#E4572E" />
                <path d="M19 38 L17 45 M29 38 L31 45" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" />
              </svg>
              {[
                { label: "موادي", x: 86, y: 80, lit: true },
                { label: "بنك الأسئلة", x: 66, y: 56, lit: true },
                { label: "أخطائي", x: 82, y: 31, lit: false },
                { label: "مساعد المذاكرة", x: 58, y: 12, lit: false },
                { label: "جولة امتحان", x: 34, y: 8, lit: false },
              ].map((node, index) => (
                <span
                  key={node.label}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
                  style={{ left: `${node.x}%`, top: `${node.y}%` }}
                >
                  <span
                    className={
                      node.lit
                        ? "flex h-10 w-10 items-center justify-center rounded-full bg-teal-500 text-sm font-extrabold text-white ring-4 ring-teal-400/25"
                        : "flex h-10 w-10 items-center justify-center rounded-full border-2 border-dashed border-white/40 bg-[#0B1F3A] text-sm font-extrabold text-white/70"
                    }
                  >
                    {index + 1}
                  </span>
                  <span className="whitespace-nowrap rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold text-white ring-1 ring-inset ring-white/15">
                    {node.label}
                  </span>
                </span>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">
              {[
                { value: questionCount ? `+${toArabicDigits(questionCount)}` : "بنك أسئلة", label: "سؤال بشرح" },
                { value: "QR", label: "حضور المجموعات" },
                { value: "واتسابك", label: "نتائج أولياء الأمور" },
              ].map((stat) => (
                <div key={stat.label} className="rounded-control bg-white/10 px-2 py-3 ring-1 ring-inset ring-white/15">
                  <p className="truncate text-sm font-extrabold sm:text-base">{stat.value}</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-white/65">{stat.label}</p>
                </div>
              ))}
            </div>
          </motion.figure>
        </div>
      </section>

      {/* ============ الفيديو التوضيحي: أول حاجة الزائر يشوفها بعد المقدمة ============ */}
      <section id="bank" className="scroll-mt-24 border-b border-line/70 bg-surface">
        <div className="mx-auto grid max-w-page items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-2 lg:gap-12">
          <div className="min-w-0">
            <p className="eyebrow">بنك الأسئلة</p>
            <h2 className="title mt-3">
              المنصة مدعومة ببنوك أسئلة قوية، وكل سؤال معاه مصدره ودرجته
            </h2>
            <p className="mt-3 max-w-xl text-body text-ink-soft">
              إنت بتختار المادة والدرس وعدد الأسئلة والدرجة، والمنصة بتجمّع الورقة من
              أسئلة موجودة في البنك — مش بتألّف سؤال. وكل إجابة على ورقة الإجابة مكتوب
              جنبها مصدرها.
            </p>
            {questionCount ? (
              <p className="mt-6 border-s-2 border-sky-600 ps-4">
                <span className="stat-value block">
                  أكتر من {toArabicDigits(questionCount)} سؤال
                </span>
                <span className="mt-2 block text-caption leading-7 text-ink-muted">
                  في بنك الأسئلة وبيزيد كل يوم — بإجابات وشرح، وجاهزة للكويزات والطبع
                </span>
              </p>
            ) : null}
          </div>
          <div className="card-dense p-5" aria-label="مواد بنك الأسئلة">
            <p className="font-extrabold text-ink">موادك حسب صفك وشعبتك</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {["عربي", "إنجليزي", "فيزياء", "كيمياء", "أحياء", "رياضيات", "تاريخ", "جغرافيا", "فلسفة ومنطق", "علم نفس"].map((subject) => (
                <span key={subject} className="rounded-full border border-line bg-surface-muted px-3 py-1.5 text-caption font-bold text-ink-soft">
                  {subject}
                </span>
              ))}
            </div>
            <p className="mt-4 border-t border-line pt-3 text-caption leading-7 text-ink-muted">
              أولى وتانية وتالتة ثانوي، عام وبكالوريا — كل طالب يشوف مواده هو بس، من غير خلط مناهج.
            </p>
          </div>
        </div>
      </section>

      <section id="explainer" className="scroll-mt-24 border-b border-line/70 bg-surface">
        <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
          <div className="mx-auto max-w-3xl text-center">
            <p className="eyebrow">شرح نظملي في ٣١ ثانية</p>
            <h2 className="title mt-3">
              مذاكرتك رحلة منظمة… وفصلك كله تحت سيطرتك
            </h2>
          </div>
          <div className="mx-auto mt-8 max-w-4xl">
            <ExplainerVideo />
          </div>
          <p className="mx-auto mt-4 max-w-3xl text-center text-caption leading-7 text-ink-soft">
            مشهدان متحركان: واحد للطالب وواحد للمدرس، بنص مصاحب وصوت عربي من متصفحك إن توفر.
          </p>
        </div>
      </section>

      {/* ============ للمدرس والسنتر ============ */}
      <section id="features" className="scroll-mt-24 border-b border-line/70">
        <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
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
            className="mt-8 grid gap-x-12 sm:grid-cols-2"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.1 }}
            variants={stagger(reduceMotion ? 0 : 0.05)}
          >
            {TEACHER_FEATURES.map((item) => (
              <motion.article key={item.title} variants={reveal} className="border-t border-line py-4">
                <h3 className="text-[0.95rem] font-bold text-ink">{item.title}</h3>
                <p className="mt-1 text-caption leading-7 text-ink-soft">{item.body}</p>
              </motion.article>
            ))}
            <motion.article variants={reveal} className="border-t border-line py-4">
              <h3 className="text-[0.95rem] font-bold text-ink">كل ده على حساب واحد</h3>
              <p className="mt-1 text-caption leading-7 text-ink-soft">
                كل ده على نفس بيانات حسابك، ومن غير أي برنامج تاني تثبته على جهاز السنتر.
              </p>
              <Link href="/signup" className="link-quiet mt-2 min-h-11">
                ابدأ الأسبوع المجاني
                <ArrowLeft size={15} aria-hidden="true" />
              </Link>
            </motion.article>
          </motion.div>


          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            <figure className="min-w-0">
              <div className="flex aspect-[2/1] w-full items-center justify-center rounded-card border border-line bg-sky-50" aria-hidden="true">
                <BookOpenCheck size={56} className="text-sky-600" />
              </div>
              <figcaption className="pt-3">
                <h3 className="text-[0.95rem] font-bold text-ink">تصحيح سؤال بسؤال، واعتمادك هو النهائي</h3>
                <p className="mt-1 text-caption leading-7 text-ink-soft">النظام يصحح ويعلّم على الورقة، وانت تراجع وتعتمد قبل ما الدرجة توصل للطالب وولي الأمر.</p>
              </figcaption>
            </figure>
            <figure className="min-w-0">
              <div className="flex aspect-[2/1] w-full items-center justify-center rounded-card border border-line bg-sky-50" aria-hidden="true">
                <QrCode size={56} className="text-sky-600" />
              </div>
              <figcaption className="pt-3">
                <h3 className="text-[0.95rem] font-bold text-ink">حضور بالكود واشتراك الشهر في نفس اللحظة</h3>
                <p className="mt-1 text-caption leading-7 text-ink-soft">مسحة واحدة على الباب تسجل الحضور وتظهر حالة الاشتراك قدام الاستقبال فورًا.</p>
              </figcaption>
            </figure>
          </div>

          <div className="mt-12">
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
        <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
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
            className="mt-8 grid gap-8 sm:grid-cols-3"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={stagger(reduceMotion ? 0 : 0.07)}
          >
            {STUDENT_FEATURES.map((item) => (
              <motion.article key={item.title} variants={reveal} className="border-t-2 border-sky-600 pt-4">
                <h3 className="text-[0.95rem] font-bold text-ink">{item.title}</h3>
                <p className="mt-1 text-caption leading-7 text-ink-soft">{item.body}</p>
              </motion.article>
            ))}
          </motion.div>

          <div className="-mx-4 mt-8 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            <div className="flex snap-x snap-mandatory gap-4">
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

          <div className="mt-8 flex flex-col items-stretch gap-3 border-t border-line pt-6 sm:flex-row sm:items-center">
            <Link href="/student/signup" className="btn-student px-6 py-3 text-base">
              اعمل حساب طالب
            </Link>
            <Link href="/student/login" className="link-quiet min-h-11 justify-center sm:px-2">
              عندك حساب؟ ادخل من هنا
            </Link>
          </div>
        </div>
      </section>

      {/* ============ أمان البيانات ============ */}
      <section id="security" className="scroll-mt-24">
        <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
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
            className="mt-8 grid gap-8 sm:grid-cols-2"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={stagger(reduceMotion ? 0 : 0.07)}
          >
            {SAFETY.map((item) => (
              <motion.article key={item.title} variants={reveal} className="border-t border-line pt-4">
                <h3 className="text-base font-bold text-ink">{item.title}</h3>
                <p className="mt-2 max-w-xl text-body leading-8 text-ink-soft">{item.body}</p>
              </motion.article>
            ))}
          </motion.div>
        </div>
      </section>

      <Credibility initial={initial} />

      {/* ============ الإغلاق ============ */}
      <motion.section
        className="border-y border-line/70 bg-surface"
        initial={initial}
        whileInView="visible"
        viewport={{ once: true, amount: 0.4 }}
        variants={reveal}
      >
        <div className="mx-auto max-w-page px-4 py-12 text-center sm:px-6 sm:py-16">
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
              className="inline-flex min-h-11 items-center font-semibold text-ink-soft underline underline-offset-4 hover:text-sky-800"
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
        subtitle={`ابدأ بـ ${trialDays} أيام مجانية بالكامل بدون بطاقة بنكية، وبعدها اختار النظام اللي يناسبك. التفعيل عبر واتساب.`}
        plans={teacherPlans(currency).filter((plan) => !disabledPlans.includes(`teacher:${plan.id}`))}
        note={teacherPlanNote(currency)}
        tone="teacher"
        initial={initial}
      />

      <PricingSection
        id="pricing-students"
        eyebrow="باقات الطلاب"
        title="ذاكر بذكاء وراجع أخطاءك أول بأول"
        subtitle="ابدأ مجاناً وجرّب بنفسك، ولما تحتاج طاقة أكبر لمذاكرتك ومذكراتك اختار الباقة اللي تناسبك."
        plans={studentPlans(currency).filter((plan) => !disabledPlans.includes(`student:${plan.id}`))}
        note={STUDENT_PLAN_NOTE}
        tone="student"
        muted
        initial={initial}
        footerLink={{ label: "عندك سؤال عن باقة الطلاب؟ كلّمنا على واتساب", href: studentWa }}
      />

      <section className="border-t border-line/70">
        <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
          <div className="mx-auto max-w-3xl">
            <InstallApp />
          </div>
        </div>
      </section>

      <LandingFaq />

    </main>
  );
}
