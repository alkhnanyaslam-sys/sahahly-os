import Link from "next/link";
import DemoHeader from "@/components/entry/DemoHeader";
import WelcomeBanner from "@/components/entry/WelcomeBanner";
import Explainer24, { WatchExplainerButton } from "@/components/entry/Explainer24";
import EntryShortcuts from "@/components/entry/EntryShortcuts";
import ServiceStatus from "@/components/entry/ServiceStatus";
import Footer from "@/components/Footer";
import InstallApp from "@/components/InstallApp";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import { DemoExplorer, DemoIcon } from "@/components/entry/DemoArt";

/**
 * لاندنج الديمو v10 حرفيًا بترتيبها النهائي بعد طبقات الحقن
 * (renderIntro + enhance + xFooterEnhance + yEnhance في index.html):
 * هيدر ← بانر ترحيب ← هيرو ← مشغل شرح 24 ثانية ← بطاقتا
 * طالب/مدرس ← خطوات «تبدأ إزاي؟» ← intro-foot ← فوتر كحلي.
 * النصوص والألوان والمسافات من المصدر؛ أزرار البدء لمسارات
 * إنشاء الحساب الحقيقية، والأسعار/التثبيت/الحالة/الإتاحة شغالة.
 * المستثنى الوحيد من الديمو: شارات/نصوص «نسخة تجريبية» وحساب
 * ولي أمر مستقل (مش موجود أصلًا في اللاندنج).
 */
const STUDENT_ITEMS: Array<[string, string, string, string, string]> = [
  ["database", "#e8f0fe", "var(--nz-blue)", "بنك أسئلة مصنّف", "أسئلة بالدرس والمستوى، وشرح واضح بعد كل إجابة."],
  ["map", "#e3f6f1", "var(--nz-teal-d)", "رحلة مذاكرة خطوة بخطوة", "مسار واضح يوريك أنت فين والخطوة الجاية إيه."],
  ["target", "#efedfd", "var(--nz-violet-d)", "مراجعة أخطاء ذكية", "أخطاؤك بتتجمع في مكان واحد عشان تثبّتها."],
  ["bot", "#fdf3e0", "#92600d", "مساعد مذاكرة", "اسأله عن درس أو خطة مراجعة، ويجاوبك من منهجك."],
  ["layers", "#e6f5ec", "#14663a", "كل موادك مفتوحة", "حسب صفك ونظامك وشعبتك — من غير ما تختار مادة مادة."],
];

const TEACHER_ITEMS: Array<[string, string, string, string, string]> = [
  ["users", "#efedfd", "var(--nz-violet-d)", "مجموعات منظمة", "كل مجموعة بطلابها ومواعيدها وتقدمها في مكان واحد."],
  ["qr", "#e8f0fe", "var(--nz-blue)", "حضور سريع", "تسجيل حضور الحصة ومتابعة الغياب أول بأول."],
  ["clipboard", "#e3f6f1", "var(--nz-teal-d)", "تقييمات من البنك", "اعمل تقييم أو ورقة أسئلة وابعته لمجموعتك."],
  ["pen", "#fdf3e0", "#92600d", "تصحيح كتابة اليد", "راجع إجابات طلابك المكتوبة واعتمد الدرجات."],
  ["mail", "#e6f5ec", "#14663a", "تقارير لأولياء الأمور", "ملخصات واضحة عن الحضور والأداء جاهزة للإرسال."],
  ["bars", "#fdeef1", "#b02a45", "متابعة النمو", "شوف تقدم طلابك ومجموعاتك ونقاط الضعف بالرسوم."],
];

const STEPS: Array<[string, string]> = [
  ["أنشئ حسابك", "اسمك وبريدك وكلمة سر — في أقل من دقيقة."],
  ["أكّد بريدك", "رمز تأكيد من 6 أرقام بيوصلك على بريدك."],
  ["حدّد صفك ونظامك وشعبتك", "عشان المنصة تتظبط على منهجك بالظبط."],
  ["ابدأ التعلم", "منصتك بتفتح على طول، وكل موادك جاهزة."],
];

function FeatureList({ items }: { items: typeof STUDENT_ITEMS }) {
  return (
    <ul className="nz-intro-list">
      {items.map(([ic, bg, color, title, body]) => (
        <li key={title}>
          <span className="nz-li-ic" style={{ background: bg, color }}>
            <DemoIcon name={ic} />
          </span>
          <span>
            <b>{title}</b>
            <span>{body}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function DemoLanding() {
  return (
    <div className="nz-entry">
      <EntryShortcuts />
      <div className="nz-intro-wrap nz-intro-anim">
        <DemoHeader />
        <WelcomeBanner />

        {/* ===== الهيرو (.intro-hero) ===== */}
        <section className="nz-intro-hero">
          <div>
            <h1>
              مذاكرتك <span className="nz-hl">رحلة منظمة</span>…
              <br />
              وفصلك كله <span className="nz-hl2">تحت سيطرتك</span>
            </h1>
            <p className="nz-lead">
              «نظملي» منصة واحدة للطالب والمدرس: الطالب يذاكر بخطوات واضحة وكل
              مواده مفتوحة، والمدرس يدير مجموعاته وحضوره وتقييماته من لوحة
              واحدة. جرّب بنفسك وشوف الفرق.
            </p>
            <div className="nz-intro-ctas">
              <Link href="/student/signup" className="nz-btn">
                <DemoIcon name="grad" /> ابدأ كطالب
              </Link>
              <Link href="/signup" className="nz-btn nz-violet">
                <DemoIcon name="users" /> ابدأ كمدرس
              </Link>
              <a href="#choose" className="nz-intro-skip">
                تخطي الشرح
              </a>
              <Link href="/pricing" className="nz-ghost-btn">
                <DemoIcon name="crown" /> الأسعار والأسئلة الشائعة
              </Link>
              <InstallApp variant="ghost" label="تثبيت كتطبيق" listenShortcut />
              <WatchExplainerButton />
              <InstallApp variant="ghost" label="ثبّت نظملي على الشاشة الرئيسية" />
              <ServiceStatus variant="ghost" label="حالة الخدمة والدعم" listenShortcut />
              <AccessibilitySettings variant="demo" listenShortcut />
            </div>
            <p className="nz-intro-note">
              <DemoIcon name="check" /> مفيش اختيار مواد — كل موادك بتفتح
              تلقائيًا حسب صفك ونظامك وشعبتك.
            </p>
          </div>
          <div className="nz-explorer-rel">
            <DemoExplorer width={400} />
            <span
              className="nz-float-chip"
              style={{ top: "5%", insetInlineStart: "3%" }}
            >
              <DemoIcon name="flame" /> خطوة بخطوة
            </span>
            <span
              className="nz-float-chip"
              style={{ bottom: "4%", insetInlineEnd: "2%" }}
            >
              <DemoIcon name="map" /> الطريق مرسوم لك
            </span>
          </div>
        </section>

        {/* ===== مشغل شرح 24 ثانية (.y-player) ===== */}
        <Explainer24 />

        {/* ===== بطاقتا الطالب والمدرس (.intro-cards) ===== */}
        <section className="nz-intro-cards" id="choose" aria-label="ابدأ كطالب أو كمدرس">
          <article className="nz-intro-card">
            <div className="nz-ic-head">
              <span
                className="nz-h-ic"
                style={{ background: "linear-gradient(140deg,#2f7bff,#0bb39a)" }}
              >
                <DemoIcon name="grad" />
              </span>
              <h2>للطالب: ذاكر وانت مطمّن</h2>
            </div>
            <p className="nz-tag">كل اللي محتاجه عشان تتقدم بثبات، في مكان واحد منظم.</p>
            <FeatureList items={STUDENT_ITEMS} />
            <Link href="/student/signup" className="nz-btn nz-block">
              ابدأ كطالب <DemoIcon name="arrow" />
            </Link>
          </article>

          <article className="nz-intro-card nz-teacher">
            <div className="nz-ic-head">
              <span
                className="nz-h-ic"
                style={{ background: "linear-gradient(140deg,#7b5cff,#1457e6)" }}
              >
                <DemoIcon name="users" />
              </span>
              <h2>للمدرس: سيطرة كاملة على فصلك</h2>
            </div>
            <p className="nz-tag">
              إدارة يومك الدراسي من غير ورق ولا لخبطة، ومتابعة حقيقية لكل طالب.
            </p>
            <FeatureList items={TEACHER_ITEMS} />
            <Link href="/signup" className="nz-btn nz-violet nz-block">
              ابدأ كمدرس <DemoIcon name="arrow" />
            </Link>
          </article>
        </section>

        {/* ===== الخطوات (.intro-steps) ===== */}
        <section className="nz-intro-steps" id="steps" aria-label="خطوات البدء في نظملي">
          <h2>تبدأ إزاي؟ أربع خطوات بس</h2>
          <div className="nz-steps-flow">
            {STEPS.map(([title, body], i) => (
              <div className="nz-step-item" key={title}>
                <span className="nz-n nz-num">{i + 1}</span>
                <span>
                  <b>{title}</b>
                  <span>{body}</span>
                </span>
              </div>
            ))}
          </div>
          <p className="nz-no-subjects">
            <DemoIcon name="spark" /> ومتقلقش من اختيار المواد: مفيش خطوة اختيار
            مواد أصلًا — كل موادك بتفتح تلقائيًا أول ما تدخل.
          </p>
        </section>

        {/* ===== intro-foot ===== */}
        <footer className="nz-intro-foot">
          <Link href="/student/signup" className="nz-btn nz-sm">
            ابدأ كطالب
          </Link>
          <Link href="/signup" className="nz-btn nz-violet nz-sm">
            ابدأ كمدرس
          </Link>
          <a href="#choose" className="nz-intro-skip">
            تخطي الشرح والدخول
          </a>
        </footer>

        {/* ===== الفوتر الكحلي (.x-footer) ===== */}
        <Footer />
      </div>
    </div>
  );
}
