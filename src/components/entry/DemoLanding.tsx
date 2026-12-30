import Link from "next/link";
import DemoHeader from "@/components/entry/DemoHeader";
import Explainer24, { WatchExplainerButton } from "@/components/entry/Explainer24";
import EntryShortcuts from "@/components/entry/EntryShortcuts";
import Footer from "@/components/Footer";
import InstallApp from "@/components/InstallApp";
import ServiceStatus from "@/components/entry/ServiceStatus";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import { DemoExplorer, DemoIcon, type DemoIconName } from "@/components/DemoIcon";
import { WordRotate, NumberTicker, Meteors } from "@/components/magic/Magic";
import { TeacherFlipCard } from "@/components/magic/VisualPhase3";
import LiveQuestionCount from "@/components/entry/LiveQuestionCount";
import { publishedQuestionCount } from "@/lib/question-count";

/**
 * لاندنج الديمو v10 حرفيًا بترتيبها النهائي بعد طبقات الحقن
 * (renderIntro + enhance + xFooterEnhance + yEnhance في index.html):
 * هيدر ← هيرو ← مشغل شرح صوتي عربي 31 ثانية ← بطاقتا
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
            <DemoIcon name={ic as DemoIconName} />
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

export default async function DemoLanding() {
  // عدد أسئلة البنك الحالي من مصدره الواحد الحي — مش رقم ثابت.
  const questionCount = await publishedQuestionCount();
  return (
    <div className="nz-entry">
      <EntryShortcuts />
      <div className="nz-intro-wrap nz-intro-anim">
        <DemoHeader />

        {/* ===== الهيرو (.intro-hero) ===== */}
        <section className="nz-intro-hero" style={{position:"relative"}}>
          <Meteors />
          <div>
            <h1>
              مذاكرتك <WordRotate words={["رحلة منظمة","خطوة بخطوة","من غير لخبطة"]} />…
              <br />
              وفصلك كله <span className="nz-hl2">تحت سيطرتك</span>
            </h1>
            <p className="nz-lead">
              «نظملي» منصة واحدة للطالب والمدرس: الطالب يذاكر بخطوات واضحة وكل
              مواده مفتوحة، والمدرس يدير مجموعاته وحضوره وتقييماته من لوحة
              واحدة. جرّب بنفسك وشوف الفرق.
            </p>
            {/* المهم فوق: بدء طالب/مدرس + شرح صوتي عريض + صف أزرار صغيرة
                (طلب إسلام الصريح)، و«تخطي الشرح» مرة واحدة في الهيدر. */}
            <div className="nz-intro-ctas">
              <div className="nz-intro-ctas-row">
                <Link href="/student/signup" className="nz-btn nz-magic-shine">
                  <DemoIcon name="grad" /><span>{"ابدأ كطالب"}</span>
                </Link>
                <Link href="/signup" className="nz-btn nz-violet">
                  <DemoIcon name="users" /><span>{"ابدأ كمدرس"}</span>
                </Link>
              </div>
              <WatchExplainerButton />
              {/* صف الأزرار الصغيرة تحت الشرح (اقتراح 1، طلب إسلام) */}
              <div className="nz-intro-smallrow">
                <Link href="/pricing" className="nz-ghost-btn">
                  <DemoIcon name="crown" /> الأسعار والأسئلة الشائعة
                </Link>
                <InstallApp variant="ghost" label="ثبّت نظملي على الشاشة الرئيسية" />
                <ServiceStatus variant="ghost" label="حالة الخدمة والدعم" listenShortcut />
                <AccessibilitySettings variant="demo" listenShortcut />
              </div>
            </div>
            <p className="nz-intro-note">
              <DemoIcon name="check" /> مفيش اختيار مواد — كل موادك بتفتح
              تلقائيًا حسب صفك ونظامك وشعبتك.
            </p>
          </div>
          <div className="nz-explorer-rel nz-magic-orbit"><span className="nz-magic-orbit-ring" aria-hidden="true"><i><DemoIcon name="book" size={15} /></i></span><span className="nz-magic-orbit-ring" aria-hidden="true" style={{inset:"-18px",animationDuration:"26s",animationDirection:"reverse"}}><i style={{animationDuration:"26s"}}><DemoIcon name="target" size={15} /></i></span>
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

        {/* ===== مشغل الشرح الصوتي العربي (.y-player) ===== */}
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
            {/* زر البدء هنا كمان (طلب إسلام): اللي يتخطى الشرح وينزل للبطاقتين يلاقيه قدامه */}
            <Link href="/student/signup" className="nz-btn">
              <DemoIcon name="grad" /><span>{"ابدأ كطالب"}</span>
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
            {/* عينة مرحلة 3: بطاقة مدرس قابلة للقلب بالنقر/التركيز */}
            <TeacherFlipCard />
            <Link href="/signup" className="nz-btn nz-violet">
              <DemoIcon name="users" /><span>{"ابدأ كمدرس"}</span>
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

        <section aria-label="أرقام نظملي" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:".8rem",margin:"1.2rem 0"}}>
          <div className="nz-magic-spot" style={{border:"1px solid rgba(47,123,255,.25)",borderRadius:16,padding:"1rem",textAlign:"center"}}>
            <b style={{fontSize:"1.6rem",display:"block"}}><LiveQuestionCount initial={questionCount} /></b><span>سؤال في بنك الأسئلة</span>
          </div>
          {[["قسم للطالب",22],["قسم للمدرس",16],["لغة ثانية متاحة",5]].map(([l,v])=>(
            <div key={l as string} className="nz-magic-spot" style={{border:"1px solid rgba(47,123,255,.25)",borderRadius:16,padding:"1rem",textAlign:"center"}}>
              <b style={{fontSize:"1.6rem",display:"block"}}><NumberTicker value={v as number} /></b><span>{l}</span>
            </div>))}
        </section>
        <div className="nz-magic-marquee" aria-label="مواد ومزايا نظملي" style={{margin:"0 0 1.2rem"}}>
          <div className="nz-magic-marquee-track">{[...["اللغة العربية","الفيزياء","الكيمياء","الأحياء","الرياضيات","اللغة الإنجليزية","التاريخ","الجغرافيا","حضور QR","تصحيح ذكي","تقارير واتساب","مساعد مذاكرة"],...["اللغة العربية","الفيزياء","الكيمياء","الأحياء","الرياضيات","اللغة الإنجليزية","التاريخ","الجغرافيا","حضور QR","تصحيح ذكي","تقارير واتساب","مساعد مذاكرة"]].map((s,i)=>(
            <span key={i} style={{border:"1px solid rgba(47,123,255,.3)",borderRadius:999,padding:".45rem 1rem",whiteSpace:"nowrap",fontWeight:700}}>{s}</span>))}
          </div>
        </div>
        <section aria-label="ليه نظملي" style={{margin:"1.2rem 0"}}>
          <p style={{margin:"0 0 .35rem",fontWeight:800,color:"var(--nz-blue)"}}>ليه نظملي؟</p>
          <h2 style={{margin:"0 0 .45rem",lineHeight:1.45}}>مشكلتك مش إنك مش بتذاكر… <span style={{color:"var(--nz-violet-d)"}}>مشكلتك إنك بتذاكر من غير نظام</span></h2>
          <p style={{margin:"0 0 1rem",color:"var(--nz-muted)",lineHeight:1.8}}>نظملي بيجمع موادك وتدريبك وأخطاءك ومدرسينك في مكان واحد، عشان تعرف تبدأ منين وتكمل إزاي.</p>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,320px),1fr))",gap:".8rem"}}>
            <article className="nz-magic-spot" style={{border:"1px solid rgba(176,42,69,.28)",borderRadius:18,padding:"1.1rem",background:"var(--nz-surface)"}}>
              <h3 style={{margin:"0 0 .8rem",color:"#b02a45"}}>من غير نظام ✕</h3>
              <ul style={{margin:0,padding:0,listStyle:"none",display:"grid",gap:".65rem",color:"var(--nz-muted)",lineHeight:1.7}}>
                {["مواد وروابط وملفات متبعترة في كل حتة","مش عارف تبدأ منين ولا الخطوة الجاية إيه","نفس الأخطاء بتتكرر ومش متجمعة قدامك","درجات كل مدرس ومجموعة في مكان مختلف"].map((item)=>(<li key={item} style={{display:"flex",gap:".55rem"}}><span aria-hidden="true" style={{color:"#b02a45",fontWeight:900}}>✕</span><span>{item}</span></li>))}
              </ul>
            </article>
            <article className="nz-magic-spot" style={{border:"1px solid rgba(11,179,154,.35)",borderRadius:18,padding:"1.1rem",background:"linear-gradient(145deg,var(--nz-teal-soft),var(--nz-surface) 62%)"}}>
              <h3 style={{margin:"0 0 .8rem",color:"var(--nz-teal-d)"}}>مع نظملي ✓</h3>
              <ul style={{margin:0,padding:0,listStyle:"none",display:"grid",gap:".65rem",color:"var(--nz-muted)",lineHeight:1.7}}>
                {["موادك مفتوحة حسب صفك ونظامك وشعبتك ولغتك التانية","بنك أسئلة مصنّف بالجزئية والمستوى وشرح بعد كل إجابة","أخطاؤك بتتجمع في «أخطائي» عشان تراجعها وتثبّتها","مدرسينك ومجموعاتك ودرجاتك عند كل مدرس في مكان واحد"].map((item)=>(<li key={item} style={{display:"flex",gap:".55rem"}}><span aria-hidden="true" style={{color:"var(--nz-teal-d)",fontWeight:900}}>✓</span><span>{item}</span></li>))}
              </ul>
            </article>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,260px),1fr))",gap:".8rem",marginTop:".8rem"}}>
            <div className="nz-magic-spot" style={{border:"1px solid rgba(47,123,255,.25)",borderRadius:16,padding:".9rem 1rem",background:"var(--nz-surface)"}}><b>للطالب:</b> <span style={{color:"var(--nz-muted)"}}>مساعد نظملي يعرف كويزاتك ونتائجك ويساعدك في الشرح والتلخيص والأسئلة.</span></div>
            <div className="nz-magic-spot" style={{border:"1px solid rgba(123,92,255,.28)",borderRadius:16,padding:".9rem 1rem",background:"var(--nz-surface)"}}><b>للمدرس:</b> <span style={{color:"var(--nz-muted)"}}>مجموعات وحضور QR وتقييمات إلكترونية وتقارير واتساب من لوحة واحدة.</span></div>
          </div>
        </section>
        {/* ===== الفوتر الكحلي (.x-footer) ===== */}
        <Footer />
      </div>
    </div>
  );
}
