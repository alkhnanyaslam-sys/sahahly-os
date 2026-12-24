/**
 * شخصية المستكشف ومسار التعلم — الهوية المعتمدة للديمو:
 * مستكشف أبيض/أزرق بخريطة وبوصلة، ومسار منقط متعرج بعقد مرقمة.
 * رسم SVG أصلي واحد يستخدمه المدخل والتسجيل والتأهيل، بلا صور قديمة.
 */
export function ExplorerMark({ className = "h-20 w-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" className={className}>
      {/* حقيبة الظهر الزرقاء */}
      <rect x="76" y="52" width="22" height="34" rx="9" fill="#2563eb" />
      <rect x="82" y="62" width="10" height="12" rx="4" fill="#EFF6FF" />
      {/* الجسم الأبيض */}
      <rect x="34" y="50" width="46" height="42" rx="16" fill="#FFFFFF" stroke="#0c1a36" strokeWidth="3" />
      {/* الرأس */}
      <circle cx="57" cy="34" r="19" fill="#FFFFFF" stroke="#0c1a36" strokeWidth="3" />
      {/* قبعة المستكشف الزرقاء */}
      <path d="M36 30 Q57 12 78 30 L84 36 Q57 27 30 36 Z" fill="#2563eb" stroke="#0c1a36" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="50" cy="36" r="2.6" fill="#0c1a36" />
      <circle cx="64" cy="36" r="2.6" fill="#0c1a36" />
      <path d="M51 44 Q57 48 63 44" stroke="#0c1a36" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="43" cy="42" r="3.4" fill="#BFDBFE" />
      <circle cx="71" cy="42" r="3.4" fill="#BFDBFE" />
      {/* الخريطة في اليد */}
      <path d="M14 66 L34 60 L48 66 L48 88 L34 82 L14 88 Z" fill="#FFF7E8" stroke="#0c1a36" strokeWidth="3" strokeLinejoin="round" />
      <path d="M20 80 C26 72 32 78 38 70" stroke="#0aa88f" strokeWidth="3" strokeLinecap="round" strokeDasharray="0.1 5" />
      <circle cx="40" cy="68" r="3.2" fill="#f2a93b" stroke="#0c1a36" strokeWidth="1.6" />
      {/* بوصلة على الصدر */}
      <circle cx="64" cy="70" r="8" fill="#EFF6FF" stroke="#0c1a36" strokeWidth="2.6" />
      <path d="M64 64 L67 70 L64 76 L61 70 Z" fill="#2563eb" />
      {/* الرجلان */}
      <path d="M46 92 L43 106 M68 92 L72 106" stroke="#0c1a36" strokeWidth="5" strokeLinecap="round" />
      <path d="M36 108 H50 M65 108 H79" stroke="#2563eb" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

const DEFAULT_NODES = ["موادي", "بنك الأسئلة", "أخطائي", "مساعد المذاكرة", "جولة امتحان"];

/** لوحة مسار تعلم مضيئة: مسار منقط متعرج، عقد مرقمة، والمستكشف واقف على عقدة. */
export function LearningPathPanel({
  title = "رحلة الطالب في نظملي",
  nodes = DEFAULT_NODES,
  litCount = 2,
  className = "",
}: {
  title?: string;
  nodes?: string[];
  litCount?: number;
  className?: string;
}) {
  const points = [
    { x: 86, y: 82 },
    { x: 64, y: 60 },
    { x: 82, y: 36 },
    { x: 56, y: 16 },
    { x: 30, y: 10 },
  ];
  const shown = nodes.slice(0, points.length);
  return (
    <div className={`learning-panel ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-extrabold text-ink">{title}</p>
        <span className="flex flex-wrap gap-1.5">
          <span className="badge-primary">خطوة بخطوة</span>
          <span className="badge-accent">الطريق مرسوم لك</span>
        </span>
      </div>
      <div className="relative mt-2 h-64 sm:h-72" aria-hidden="true">
        <svg viewBox="0 0 100 90" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <path
            d="M86 74 C 74 68, 58 64, 66 52 C 74 41, 90 38, 82 28 C 74 18, 52 20, 56 12 C 59 6, 42 5, 30 8"
            fill="none"
            stroke="var(--primary)"
            strokeOpacity="0.45"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="0.1 5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span className="absolute -translate-x-1/2 -translate-y-full" style={{ left: "64%", top: "59%" }}>
          <ExplorerMark className="anim-float h-20 w-20 sm:h-24 sm:w-24" />
        </span>
        {shown.map((label, index) => {
          const point = points[index];
          const lit = index < litCount;
          return (
            <span
              key={label}
              className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            >
              <span className={lit ? "path-node path-node-done" : "path-node"}>{index + 1}</span>
              <span className="path-node-label">{label}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** مسار تقدم مرقم لشاشات الحساب والتأهيل. */
export function AuthSteps({
  steps,
  current = 0,
  className = "",
}: {
  steps: string[];
  current?: number;
  className?: string;
}) {
  return (
    <ol className={`auth-steps ${className}`} aria-label="خطوات البدء">
      {steps.map((label, index) => (
        <li
          key={label}
          className="auth-step"
          data-state={index < current ? "done" : index === current ? "current" : "todo"}
          aria-current={index === current ? "step" : undefined}
        >
          <span className="auth-step-node">{index + 1}</span>
          <span className="auth-step-label">{label}</span>
        </li>
      ))}
    </ol>
  );
}
