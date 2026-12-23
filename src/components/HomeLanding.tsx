"use client";

import Link from "next/link";
import Image from "next/image";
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
import { ArrowLeft } from "lucide-react";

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
      {/* ============ الهيرو ============ */}
      <section className="aurora grid-lines border-b border-line/70">
        <div className="mx-auto grid max-w-page items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] lg:gap-12">
          <motion.div
            initial={initial}
            animate="visible"
            variants={stagger(reduceMotion ? 0 : 0.08)}
            className="min-w-0"
          >
            <motion.p variants={reveal} className="eyebrow">
              نظام متكامل للمدرس والسنتر والطالب في مصر
            </motion.p>

            <motion.h1 variants={reveal} className="display mt-4 text-ink">
              أدر سنترك وصحّح أوراق مئات الطلاب في دقائق
              <span className="mt-1.5 block text-sky-700">من غير سهر ولا دفاتر</span>
            </motion.h1>

            <motion.p variants={reveal} className="lead mt-4 max-w-xl">
              نظام متكامل للمدرس والسنتر والطالب في مصر: تصحيح آلي بالذكاء الاصطناعي سؤالاً بسؤال،
              حضور بالكود، وتحصيل الاشتراكات على شاشة واحدة — مع حساب خاص لكل طالب يراجع فيه أخطاءه
              تلقائياً.
            </motion.p>

            <motion.div variants={reveal} className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/signup" className="btn-primary group w-full px-6 py-3 text-base sm:w-auto">
                جرّب أسبوعًا كاملًا مجانًا — من غير بطاقة بنكية
                <ArrowLeft
                  size={18}
                  aria-hidden="true"
                  className="transition-transform duration-200 ease-smooth group-hover:-translate-x-1"
                />
              </Link>
              <Link href="/student/signup" className="btn-secondary w-full px-6 py-3 text-base sm:w-auto">
                اعمل حساب طالب
              </Link>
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

          <motion.figure
            initial={initial}
            animate="visible"
            variants={{
              hidden: { opacity: 0, y: 24 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.1 } },
            }}
            className="relative min-w-0"
          >
            <div>
              {/* اللوحة كاملة بعرض العمود: مفيش كارت مقصوص ولا نص متقطوع في أي عرض. */}
              {/* المكان ده كان فيه صورة شاشة لوحة اليوم. اتشالت بقرار صاحب
                  المنصة (٢٠ ديسمبر): الزائر بيشوف العلامة، مش صورة من جوه
                  النظام. نفس المقاس ونفس الإطار، فالعمود مش بيتقفّل. */}
              {/* مش إطار فاضي وعلامة صغيرة في نصه: ده بيتقري كصورة مالبستش.
                  العلامة كبيرة، وتحتها سطر بيقول المنصة بتعمل إيه، والارتفاع
                  اتقصّ عشان المساحة تبان مقصودة مش فاضلة. */}
              <Image
                src="/illustrations/hero-classroom.svg"
                unoptimized
                alt="مدرّسة مصرية بتساعد طلاب تالتة ثانوي في سنتر تعليمي"
                width={1200}
                height={750}
                priority
                sizes="(min-width: 1024px) 560px, 100vw"
                className="aspect-[504/340] w-full rounded-card border border-line object-cover"
              />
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
          <Image
            src="/illustrations/student-study.svg"
            unoptimized
            alt="طالب تالتة ثانوي بيذاكر مواد علمية وأدبية ولغات من بنك الأسئلة"
            width={1200}
            height={570}
            loading="lazy"
            sizes="(min-width: 1024px) 560px, 100vw"
            className="aspect-[2/1] w-full rounded-card border border-line object-cover"
          />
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
              <Image src="/illustrations/grading.svg" alt="تصحيح أوراق امتحانات الطلاب ومتابعة الدرجات على تابلت" width={1200} height={570} loading="lazy" sizes="(min-width: 640px) 560px, 100vw" className="aspect-[2/1] w-full rounded-card border border-line object-cover" unoptimized />
              <figcaption className="pt-3">
                <h3 className="text-[0.95rem] font-bold text-ink">تصحيح سؤال بسؤال، واعتمادك هو النهائي</h3>
                <p className="mt-1 text-caption leading-7 text-ink-soft">النظام يصحح ويعلّم على الورقة، وانت تراجع وتعتمد قبل ما الدرجة توصل للطالب وولي الأمر.</p>
              </figcaption>
            </figure>
            <figure className="min-w-0">
              <Image src="/illustrations/attendance-qr.svg" alt="طالب بيسجل حضوره بكود QR عند استقبال السنتر" width={1200} height={570} loading="lazy" sizes="(min-width: 640px) 560px, 100vw" className="aspect-[2/1] w-full rounded-card border border-line object-cover" unoptimized />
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
