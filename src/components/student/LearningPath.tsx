import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Compass,
  Flag,
  LibraryBig,
  Lock,
  MessagesSquare,
  Sparkles,
  Sun,
  TentTree,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { toArabicDigits } from "@/lib/utils";

/**
 * رحلة تعلّم الطالب كخريطة حقيقية (الديمو المعتمد): مستكشف أصلي
 * مرسوم هنا بخريطة وبوصلة وحقيبة، مسار منقّط متعرّج، وعقد أقسام
 * بأيقونات خطية — كل عقدة رابط حقيقي لقسمه. العقد المضيئة بعدد
 * كويزات الطالب المنتهية الفعلي بس؛ مفيش تقدم وهمي: أول عقدة هي
 * نقطة البداية، وكل كويز منتهي بيحرّك المستكشف خطوة.
 * مواد الطالب الحقيقية (من تخصيص صفه وشعبته) بتظهر شرائح تحت
 * الخريطة بعدد أسئلتها الجاهز الفعلي، ولو مفيش مواد لسه الحالة
 * بتقول كده صراحة.
 */

interface PathNode {
  href: string;
  label: string;
  icon: LucideIcon;
  x: number;
  y: number;
}

const NODES: readonly PathNode[] = [
  { href: "/student/today", label: "النهاردة", icon: Sun, x: 90, y: 80 },
  { href: "/student/quiz/new", label: "كويز جديد", icon: Sparkles, x: 70, y: 60 },
  { href: "/student/bank", label: "بنك الأسئلة", icon: LibraryBig, x: 86, y: 40 },
  { href: "/student/chat", label: "مساعد المذاكرة", icon: MessagesSquare, x: 64, y: 24 },
  { href: "/student/exam-round", label: "جولة امتحان", icon: Timer, x: 40, y: 34 },
  { href: "/student/camp", label: "المعسكر", icon: TentTree, x: 16, y: 16 },
] as const;

/** المستكشف: شخصية أصلية — قبعة، وجه، جاكيت أخضر مزرق، خريطة في إيده، حقيبة بنفسجية. */
function Explorer({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 96 96"
      className={className}
      style={style}
      role="img"
      aria-label="المستكشف واقف عند خطوتك الحالية في رحلة التعلم"
    >
      {/* حقيبة الظهر */}
      <rect x="60" y="42" width="16" height="26" rx="7" fill="#7c6ce8" />
      <rect x="64" y="50" width="8" height="9" rx="3" fill="#a99bf2" />
      {/* الرجلين والحذاء */}
      <path d="M40 72 L36 86 M54 72 L58 86" stroke="#0c1a36" strokeWidth="6" strokeLinecap="round" />
      <path d="M30 88 h11 M53 88 h11" stroke="#2563EB" strokeWidth="5" strokeLinecap="round" />
      {/* الجسم: جاكيت أخضر مزرق */}
      <rect x="32" y="42" width="32" height="34" rx="11" fill="#0aa88f" />
      <rect x="32" y="42" width="32" height="10" rx="5" fill="#077a66" />
      {/* الخريطة المفتوحة في إيده */}
      <path d="M14 58 L30 52 L44 58 L58 52 L58 72 L44 78 L30 72 L14 78 Z" fill="#fdf6e9" stroke="#0c1a36" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M30 52 V72 M44 58 V78" stroke="#E7D9BE" strokeWidth="2" />
      <path d="M19 71 C 26 63, 34 69, 40 62 C 45 57, 50 61, 54 57" fill="none" stroke="#2563EB" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 5" />
      <circle cx="19" cy="71" r="2.6" fill="#0aa88f" />
      <path d="M54 52 v-7 l6 2.6 -6 2.6" fill="#f2a93b" />
      {/* الإيدين */}
      <circle cx="15" cy="66" r="4.4" fill="#F2C49B" />
      <circle cx="59" cy="64" r="4.4" fill="#F2C49B" />
      {/* الرأس */}
      <circle cx="47" cy="30" r="15" fill="#F2C49B" />
      <circle cx="42" cy="30" r="1.9" fill="#0c1a36" />
      <circle cx="53" cy="30" r="1.9" fill="#0c1a36" />
      <path d="M42 37 Q47.5 41 53 37" fill="none" stroke="#0c1a36" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="37" cy="35" r="2.6" fill="#F0A868" opacity="0.65" />
      <circle cx="58" cy="35" r="2.6" fill="#F0A868" opacity="0.65" />
      {/* قبعة المستكشف */}
      <path d="M31 24 Q47 8 63 24 L67 28 Q47 20 27 28 Z" fill="#0c1a36" />
      <rect x="36" y="14" width="22" height="8" rx="4" fill="#16294e" />
      {/* بوصلة صغيرة على الصدر */}
      <circle cx="47" cy="48" r="4.6" fill="#fdf6e9" stroke="#0c1a36" strokeWidth="1.6" />
      <path d="M47 44.6 L48.6 48 L47 51.4 L45.4 48 Z" fill="#f2a93b" />
    </svg>
  );
}

export default function LearningPath({
  finishedQuizzes,
  subjects = [],
  subjectsKnown = true,
}: {
  finishedQuizzes: number;
  /** مواد الطالب الحقيقية من تخصيصه، بعدد الأسئلة الجاهز لكل مادة. */
  subjects?: { name: string; printable: number }[];
  /** false لما التخصيص لسه ناقص: الحالة الصادقة بدل شرائح فاضية. */
  subjectsKnown?: boolean;
}) {
  const litCount = Math.min(NODES.length, 1 + finishedQuizzes);
  const explorer = NODES[Math.min(litCount - 1, NODES.length - 1)]!;

  return (
    <section className="panel overflow-hidden" aria-label="رحلة تعلّمك">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 items-center justify-center rounded-control"
            style={{ backgroundColor: "var(--secondary-soft)", color: "var(--secondary)" }}
          >
            <Compass size={18} />
          </span>
          <div>
            <h2 className="text-base font-extrabold leading-6 text-ink">رحلة تعلّمك</h2>
            <p className="text-caption leading-5 text-ink-muted">
              {finishedQuizzes > 0
                ? `خلّصت ${toArabicDigits(finishedQuizzes)} كويز — المستكشف واقف عند خطوتك الحالية.`
                : "ابدأ أول كويز وخلّي المستكشف يتحرك في الخريطة."}
            </p>
          </div>
        </div>
        <Link href="/student/quiz/new" className="btn-teal px-4">
          <Sparkles size={16} aria-hidden="true" />
          كويز جديد
        </Link>
      </div>

      {/* الخريطة: شبكة نقط هادية + تلال + مسار منقّط متعرّج + عقد */}
      <div
        className="relative mx-4 mb-4 mt-3 h-64 overflow-hidden rounded-card border border-line sm:mx-5 sm:h-72"
        style={{
          backgroundColor: "rgb(var(--surface-2))",
          backgroundImage: "radial-gradient(rgb(var(--line-strong) / 0.45) 1.2px, transparent 1.2px)",
          backgroundSize: "22px 22px",
        }}
      >
        <svg viewBox="0 0 100 90" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          {/* تلال الخريطة */}
          <path d="M0 90 L0 74 Q 18 60 34 72 T 68 70 T 100 76 L100 90 Z" fill="var(--secondary-soft)" opacity="0.8" />
          <path d="M0 90 L0 82 Q 24 70 46 80 T 100 84 L100 90 Z" fill="var(--primary-soft)" opacity="0.9" />
          {/* المسار المنقّط المتعرّج */}
          <path
            d="M90 72 C 80 64, 62 62, 70 54 C 78 46, 94 44, 86 36 C 78 28, 56 30, 64 21.6 C 70 15, 48 20, 40 30.6 C 33 40, 24 24, 16 14.4"
            fill="none"
            stroke="var(--primary)"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray="0.1 5.2"
            vectorEffect="non-scaling-stroke"
            opacity="0.75"
          />
        </svg>

        {/* علم النهاية عند المعسكر */}
        <span aria-hidden="true" className="absolute text-ink-muted" style={{ left: "11%", top: "4%" }}>
          <Flag size={18} />
        </span>

        <Explorer
          className="anim-float absolute z-10 h-20 w-20 -translate-x-1/2 -translate-y-[92%] drop-shadow-sm sm:h-24 sm:w-24"
          style={{ left: `${explorer.x}%`, top: `${explorer.y}%` }}
        />

        {NODES.map((node, index) => {
          const state = index < litCount - 1 ? "done" : index === litCount - 1 ? "current" : "locked";
          const Icon = node.icon;
          return (
            <Link
              key={node.href}
              href={node.href}
              className="group absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
              style={{ left: `${node.x}%`, top: `${node.y}%` }}
              aria-label={`${node.label}${state === "done" ? " — عديتها" : state === "current" ? " — خطوتك الحالية" : ""}`}
            >
              <span
                className="flex size-11 items-center justify-center rounded-full border-2 transition-transform group-hover:scale-110 sm:size-12"
                style={
                  state === "done"
                    ? { backgroundColor: "#0aa88f", borderColor: "#077a66", color: "#fff", boxShadow: "0 4px 0 #077a66" }
                    : state === "current"
                      ? { backgroundColor: "var(--primary)", borderColor: "var(--primary-hover)", color: "#fff", boxShadow: "0 4px 0 #1e40af, var(--ring-halo)" }
                      : { backgroundColor: "rgb(var(--surface))", borderColor: "rgb(var(--line-strong))", color: "rgb(var(--ink-muted))" }
                }
              >
                {state === "done" ? <Check size={19} strokeWidth={3} aria-hidden="true" /> : <Icon size={19} aria-hidden="true" />}
              </span>
              <span className="flex items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-extrabold leading-4 text-ink-soft shadow-sm">
                {state === "locked" ? <Lock size={10} aria-hidden="true" /> : null}
                {node.label}
              </span>
            </Link>
          );
        })}
      </div>

      {/* مواد الطالب الحقيقية */}
      <div className="border-t border-line px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
            <BookOpen size={16} aria-hidden="true" style={{ color: "var(--primary-hover)" }} />
            موادك
          </span>
          {subjects.length > 0 ? (
            subjects.map((subject) => (
              <Link
                key={subject.name}
                href="/student/bank"
                className="badge-quiet min-h-8 px-3 py-1 text-xs hover:border-line-strong"
              >
                {subject.name}
                <span className="font-bold text-ink-muted">
                  {subject.printable > 0 ? `${toArabicDigits(subject.printable)} سؤال` : "قريبًا"}
                </span>
              </Link>
            ))
          ) : (
            <span className="text-caption text-ink-muted">
              {subjectsKnown
                ? "موادك هتظهر هنا أول ما تتحدد من صفك وشعبتك."
                : "كمّل بيانات صفك وشعبتك وموادك هتظهر هنا تلقائيًا."}
            </span>
          )}
          <Link href="/student/bank" className="link-quiet ms-auto">
            بنك الأسئلة
            <ArrowLeft size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
