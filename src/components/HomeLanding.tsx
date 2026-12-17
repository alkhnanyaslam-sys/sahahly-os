"use client";

import Link from "next/link";
import Image from "next/image";
import AppShowcase from "@/components/AppShowcase";
import TelegramCta from "@/components/TelegramCta";
import { whatsappHref } from "@/lib/wa-link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import {
  ArrowLeft,
  BarChart3,
  BookOpenCheck,
  CalendarClock,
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

            <motion.div variants={reveal} className="mt-4">
              <TelegramCta variant="strip" />
            </motion.div>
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

      {/* ============ قسم المدرس والسنتر ============ */}
      <section id="features" className="scroll-mt-24">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6 sm:py-16">
          <div className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
            <motion.div initial={initial} whileInView="visible" viewport={{ once: true, amount: 0.4 }} variants={reveal}>
              <p className="eyebrow">للمدرس والسنتر</p>
              <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-3xl">
                شغله هو كمان، من أول أسبوع في الشهر
              </h2>
              <p className="mt-3 max-w-2xl text-ink-muted">
                كل حاجة تحت دي بتشتغل على بياناته هو، من شاشة واحدة، ومن غير دفاتر.
              </p>
            </motion.div>
            <motion.div
              className="mx-auto w-full max-w-[320px]"
              initial={initial}
              whileInView="visible"
              viewport={{ once: true, amount: 0.3 }}
              variants={reveal}
            >
              <Image
                src="/brand/section-teacher.svg"
                alt=""
                width={640}
                height={400}
                className="h-auto w-full"
                aria-hidden="true"
              />
            </motion.div>
          </div>

          <motion.div
            className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.05 } } }}
          >
            {TEACHER_BOXES.map((box) => {
              const Icon = box.icon;
              return (
                <motion.article key={box.title} variants={reveal} className="card p-5">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[15px] font-bold text-ink">{box.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-6 text-ink-soft">{box.caption}</p>
                </motion.article>
              );
            })}
          </motion.div>
        </div>
      </section>

      <AppShowcase />

      {/* ============ قسم الطالب ============ */}
      <section id="students" className="scroll-mt-24 border-y border-line bg-surface-muted">
        <div className="mx-auto max-w-page px-4 py-14 sm:px-6 sm:py-16">
          <div className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
            <motion.div initial={initial} whileInView="visible" viewport={{ once: true, amount: 0.4 }} variants={reveal}>
              <p className="eyebrow">قسم الطالب</p>
              <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-3xl">
                شاشته هو، من أول ما يعمل حسابه
              </h2>
              <p className="mt-3 max-w-2xl text-ink-muted">
                كل حاجة تحت دي شغالة النهاردة على حسابه، من غير كود من السنتر ولا ولي أمر.
              </p>
            </motion.div>
            <motion.div
              className="mx-auto w-full max-w-[320px]"
              initial={initial}
              whileInView="visible"
              viewport={{ once: true, amount: 0.3 }}
              variants={reveal}
            >
              <Image
                src="/brand/section-student.svg"
                alt=""
                width={640}
                height={400}
                className="h-auto w-full"
                aria-hidden="true"
              />
            </motion.div>
          </div>

          <motion.div
            className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            variants={{ hidden: {}, visible: { transition: { staggerChildren: reduceMotion ? 0 : 0.05 } } }}
          >
            {STUDENT_BOXES.map((box) => {
              const Icon = box.icon;
              return (
                <motion.article key={box.title} variants={reveal} className="card p-5">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[15px] font-bold text-ink">{box.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-6 text-ink-soft">{box.caption}</p>
                </motion.article>
              );
            })}
          </motion.div>

          <div className="mt-10 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <Link href="/student/signup" className="btn-student px-7 py-3.5 text-base">
              اعمل حساب طالب
            </Link>
            <Link
              href="/student/login"
              className="tap text-sm font-semibold text-sky-700 underline-offset-4 hover:underline sm:px-2"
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
              className="inline-flex items-center gap-2 text-sm font-semibold text-ink-soft hover:text-sky-800"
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
