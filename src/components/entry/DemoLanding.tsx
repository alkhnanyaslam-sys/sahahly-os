import Link from "next/link";
import {
  ArrowLeft,
  BookOpenCheck,
  Check,
  GraduationCap,
  Headphones,
  QrCode,
  Tags,
  Users,
} from "lucide-react";
import DemoHeader from "@/components/entry/DemoHeader";
import ServiceStatus from "@/components/entry/ServiceStatus";
import DemoTour from "@/components/entry/DemoTour";
import Footer from "@/components/Footer";
import ExplainerVideo from "@/components/ExplainerVideo";
import InstallApp from "@/components/InstallApp";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import { ExplorerMark, LearningPathPanel } from "@/components/ExplorerPath";
import { toArabicDigits } from "@/lib/utils";

/**
 * لاندنج الديمو المعتمد حرفيًا وبالترتيب:
 * هيدر ← هيرو ← مشغل شرح صوتي ← بطاقتا طالب/مدرس ← أربع خطوات
 * كحلية ← فوتر كحلي. لا أقسام لاندنج قديمة على الرئيسية؛
 * الأسعار والأسئلة صفحات مستقلة بروابطها.
 */
const STUDENT_FEATURES = [
  "كل موادك مفتوحة تلقائيًا حسب صفك ونظامك وشعبتك",
  "بنك أسئلة بإجابات وشرح لكل سؤال",
  "كويز على أي درس والنتيجة والشرح على طول",
  "كل سؤال تغلط فيه يرجع لك في وقته لحد ما تتقنه",
  "مساعد مذاكرة وخطة مراجعة لحد يوم الامتحان",
];

const TEACHER_FEATURES = [
  "تصحيح ورق طلابك سؤال بسؤال، واعتمادك هو النهائي",
  "حضور بالكود QR واشتراك الشهر على شاشة واحدة",
  "مجموعاتك وطلابك منظمين من غير دفاتر",
  "مولّد امتحانات بتلات نماذج (أ، ب، ج)",
  "نتائج أولياء الأمور من رقم الواتساب بتاعك أنت",
  "تحليل نقاط الضعف لكل مجموعة ولكل درس",
];

const STEPS = [
  { title: "اعمل حسابك", body: "طالب أو مدرس، ببريدك وكلمة سر أو بحساب Google." },
  { title: "أكّد بريدك", body: "كود 6 أرقام بيوصلك على بريدك وتدخّله مرة واحدة." },
  { title: "ظبّط رحلتك", body: "الطالب يختار صفه ونظامه وفصله، والمدرس يجهّز مجموعته الأولى." },
  { title: "ابدأ على طول", body: "مواد الطالب بتفتح تلقائيًا، ولوحة المدرس جاهزة لشغله." },
];

export default function DemoLanding({ questionCount = 0 }: { questionCount?: number }) {
  return (
    <>
      <DemoHeader />
      <main>
        {/* ===== الهيرو ===== */}
        <section className="entry-hero border-b border-line">
          <div className="shell grid items-center gap-8 py-10 sm:py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-12">
            <div className="min-w-0">
              <p className="eyebrow">نظملي — للطالب والمدرس والسنتر في مصر</p>
              <h1 className="display mt-4 text-ink">
                مذاكرتك رحلة منظمة…
                <span className="mt-1.5 block text-primary">وفصلك كله تحت سيطرتك</span>
              </h1>
              <p className="lead mt-4 max-w-xl">
                الطالب يعرف يذاكر إيه ويراجع غلطاته في وقتها، والمدرس يصحح ويتابع
                الحضور والاشتراكات ويرسل النتائج لأولياء الأمور من رقمه — كله في مكان واحد.
              </p>
              {questionCount > 0 ? (
                <p className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-pill border border-primary-soft bg-primary-soft px-3.5 text-caption font-extrabold text-primary-deep">
                  <BookOpenCheck size={15} aria-hidden="true" />
                  بنك الأسئلة فيه أكتر من {toArabicDigits(questionCount)} سؤال بإجابات وشرح
                </p>
              ) : null}

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/student/signup" className="btn-primary px-6 py-3 text-base">
                  <GraduationCap size={18} aria-hidden="true" />
                  ابدأ كطالب
                  <ArrowLeft size={16} aria-hidden="true" />
                </Link>
                <Link href="/signup" className="btn-accent px-6 py-3 text-base">
                  <Users size={18} aria-hidden="true" />
                  ابدأ كمدرس
                  <ArrowLeft size={16} aria-hidden="true" />
                </Link>
              </div>
              <p className="mt-3 text-caption font-semibold text-ink-muted">
                عندك حساب؟{" "}
                <Link href="/student/login" className="link-quiet tap">دخول الطالب</Link>
                {" · "}
                <Link href="/login" className="link-quiet tap">دخول المدرس</Link>
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5">
                <Link href="/pricing" className="btn-secondary px-4">
                  <Tags size={16} aria-hidden="true" />
                  الأسعار
                </Link>
                <a href="#explainer" className="btn-secondary px-4">
                  <Headphones size={16} aria-hidden="true" />
                  الشرح الصوتي
                </a>
                <DemoTour />
                <ServiceStatus />
                <AccessibilitySettings hideLabel={false} className="shadow-[0_4px_0_rgb(var(--line-strong))]" />
              </div>

              <div className="mt-5 max-w-xl">
                <InstallApp variant="strip" />
              </div>
            </div>

            <div className="min-w-0">
              <LearningPathPanel />
              <div className="mt-3 flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-card">
                <ExplorerMark className="anim-float h-14 w-14 shrink-0" />
                <p className="text-caption font-bold leading-7 text-ink-soft">
                  المستكشف ماشي معاك خطوة بخطوة، والطريق مرسوم لك من أول درس لحد يوم الامتحان.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ===== مشغل الشرح الصوتي: مشهدان طالب/مدرس 0:31 ===== */}
        <section id="explainer" className="scroll-mt-24 border-b border-line/70 bg-surface">
          <div className="shell py-12 sm:py-16">
            <div className="mx-auto max-w-3xl text-center">
              <p className="eyebrow">شرح نظملي في ٣١ ثانية</p>
              <h2 className="title mt-3">اسمع الشرح وشوف رحلتك</h2>
              <p className="mt-3 text-body text-ink-soft">
                مشهد للطالب ومشهد للمدرس، بنص مصاحب وصوت عربي من متصفحك إن توفر،
                وتحكم كامل في التشغيل والتقدم.
              </p>
            </div>
            <div className="mx-auto mt-8 max-w-4xl">
              <ExplainerVideo />
            </div>
          </div>
        </section>

        {/* ===== بطاقتا الطالب والمدرس ===== */}
        <section id="choose" className="scroll-mt-24 border-b border-line/70">
          <div className="shell py-12 sm:py-16">
            <div className="grid gap-5 lg:grid-cols-2">
              <article className="choice-card choice-card-student !p-6 sm:!p-8">
                <p className="flex items-center gap-2 text-lg font-extrabold text-ink">
                  <span className="icon-tile"><GraduationCap size={20} aria-hidden="true" /></span>
                  للطالب: ذاكر وانت مطمّن
                </p>
                <ul className="mt-5 space-y-3">
                  {STUDENT_FEATURES.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-body leading-8 text-ink-soft">
                      <Check size={17} aria-hidden="true" className="mt-1.5 shrink-0 text-accent" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <Link href="/student/signup" className="btn-primary mt-6 w-full justify-center px-5 py-3 text-base">
                  ابدأ كطالب
                  <ArrowLeft size={16} aria-hidden="true" />
                </Link>
              </article>

              <article className="choice-card choice-card-teacher !p-6 sm:!p-8">
                <p className="flex items-center gap-2 text-lg font-extrabold text-ink">
                  <span className="icon-tile icon-tile-violet"><Users size={20} aria-hidden="true" /></span>
                  للمدرس: سيطرة كاملة على فصلك
                </p>
                <ul className="mt-5 space-y-3">
                  {TEACHER_FEATURES.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-body leading-8 text-ink-soft">
                      <Check size={17} aria-hidden="true" className="mt-1.5 shrink-0 text-accent" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <Link href="/signup" className="btn-accent mt-6 w-full justify-center px-5 py-3 text-base">
                  ابدأ كمدرس
                  <ArrowLeft size={16} aria-hidden="true" />
                </Link>
              </article>
            </div>
            <p className="mt-5 flex items-center justify-center gap-2 text-center text-caption font-semibold text-ink-muted">
              <QrCode size={15} aria-hidden="true" />
              حضور المجموعات بالكود، ونتائج أولياء الأمور من واتساب المدرس نفسه.
            </p>
          </div>
        </section>

        {/* ===== أربع خطوات كحلية ===== */}
        <section id="steps" className="scroll-mt-24 text-white" style={{ backgroundColor: "#0c1a36" }} aria-label="خطوات البدء في نظملي">
          <div className="shell py-12 sm:py-16">
            <div className="flex items-center gap-4">
              <ExplorerMark className="anim-float h-16 w-16 shrink-0 sm:h-20 sm:w-20" />
              <div>
                <h2 className="text-2xl font-extrabold leading-snug sm:text-3xl">تبدأ إزاي؟ أربع خطوات بس</h2>
                <p className="mt-1 text-sm font-semibold text-white/70">من إنشاء الحساب لحد أول خطوة في رحلتك.</p>
              </div>
            </div>
            <ol className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => (
                <li key={step.title} className="rounded-panel bg-white/[0.07] p-5 ring-1 ring-white/15">
                  <span
                    className="flex size-11 items-center justify-center rounded-full text-base font-extrabold text-white"
                    style={{ backgroundColor: index % 2 === 0 ? "#2563eb" : "#0aa88f", boxShadow: "0 4px 0 rgba(0,0,0,0.35)" }}
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <h3 className="mt-4 font-extrabold">{step.title}</h3>
                  <p className="mt-1.5 text-caption leading-7 text-white/70">{step.body}</p>
                </li>
              ))}
            </ol>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link href="/student/signup" className="btn-primary px-6 py-3 text-base">
                ابدأ كطالب
                <ArrowLeft size={16} aria-hidden="true" />
              </Link>
              <Link href="/signup" className="btn-accent px-6 py-3 text-base">
                ابدأ كمدرس
                <ArrowLeft size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
