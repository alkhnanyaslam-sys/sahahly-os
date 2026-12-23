import Link from "next/link";

/**
 * مسار تعلّم منقّط متعرّج بشخصية مستكشف (SVG أصلي بسيط مرسوم هنا،
 * مش منسوخ من أي منصة). العقد روابط حقيقية لأقسام الطالب، والعقد
 * المضيئة بعدد كويزاته المنتهية الفعلي — مفيش تقدم وهمي: أول عقدة
 * مضيئة دايمًا لأنها نقطة البداية، والباقي بيضيء مع كل كويز منتهي.
 */
const NODES = [
  { href: "/student/today", label: "النهاردة", x: 88, y: 78 },
  { href: "/student/quiz/new", label: "كويز جديد", x: 68, y: 58 },
  { href: "/student/bank", label: "بنك الأسئلة", x: 84, y: 38 },
  { href: "/student/chat", label: "مساعد المذاكرة", x: 62, y: 20 },
  { href: "/student/exam-round", label: "جولة امتحان", x: 38, y: 10 },
] as const;

export default function LearningPath({ finishedQuizzes }: { finishedQuizzes: number }) {
  const litCount = Math.min(NODES.length, 1 + finishedQuizzes);
  const explorer = NODES[Math.min(litCount - 1, NODES.length - 1)]!;

  return (
    <section className="card mt-4 overflow-hidden p-4 sm:p-5" aria-label="مسار تعلّمك">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-extrabold text-ink">مسار تعلّمك</h2>
        <p className="text-caption text-ink-muted">
          {finishedQuizzes > 0
            ? "كل كويز بتخلّصه بيقرّبك خطوة في المسار."
            : "ابدأ أول كويز وخلّي المستكشف يتحرك."}
        </p>
      </div>

      <div className="relative mt-2 h-44 sm:h-52">
        <svg
          viewBox="0 0 100 90"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <path
            d="M88 78 C 76 70, 60 66, 68 58 C 76 50, 92 46, 84 38 C 76 30, 54 28, 62 20 C 68 14, 48 12, 38 10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="0.1 4.5"
            className="text-ink-muted/60"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* المستكشف: شخصية أصلية بسيطة — قبعة وبوصلة وحقيبة ظهر. */}
        <svg
          viewBox="0 0 48 48"
          className="absolute h-12 w-12 -translate-x-1/2 -translate-y-full sm:h-14 sm:w-14"
          style={{ left: `${explorer.x}%`, top: `${explorer.y}%` }}
          role="img"
          aria-label="المستكشف واقف عند خطوتك الحالية في المسار"
        >
          <circle cx="24" cy="17" r="8" fill="#F2C49B" />
          <path d="M12 15 Q24 4 36 15 L38 18 Q24 13 10 18 Z" fill="#0B1F3A" />
          <rect x="15" y="24" width="18" height="14" rx="5" fill="#0E7C86" />
          <rect x="30" y="25" width="7" height="11" rx="3" fill="#7C6BD9" />
          <circle cx="21" cy="30" r="3.4" fill="#FFF7E8" stroke="#0B1F3A" strokeWidth="1.4" />
          <path d="M21 27.6 L22.4 30 L21 32.4 L19.6 30 Z" fill="#E4572E" />
          <path d="M19 38 L17 45 M29 38 L31 45" stroke="#0B1F3A" strokeWidth="3.4" strokeLinecap="round" />
        </svg>

        {NODES.map((node, index) => {
          const lit = index < litCount;
          return (
            <Link
              key={node.href}
              href={node.href}
              className="group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
              style={{ left: `${node.x}%`, top: `${node.y}%` }}
              aria-label={`${node.label}${lit ? " — وصلت لها" : ""}`}
            >
              <span
                className={
                  lit
                    ? "flex h-9 w-9 items-center justify-center rounded-full bg-[#0E7C86] text-sm font-extrabold text-white ring-4 ring-[#0E7C86]/20 transition-transform group-hover:scale-110"
                    : "flex h-9 w-9 items-center justify-center rounded-full border-2 border-dashed border-line-strong bg-surface text-sm font-extrabold text-ink-muted transition-transform group-hover:scale-110"
                }
              >
                {index + 1}
              </span>
              <span className="whitespace-nowrap rounded-full bg-surface/90 px-2 py-0.5 text-caption font-bold text-ink-soft">
                {node.label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
