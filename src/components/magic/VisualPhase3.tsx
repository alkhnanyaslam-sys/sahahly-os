"use client";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import "./visual-phase3.css";

/**
 * عينات المرحلة 3 البصرية (بموافقة إسلام) — خفيفة، بلا مكتبات ولا صور:
 * 1) TiltWrap: ميل ثلاثي خفيف جدًا لبطاقة المادة مع الماوس فقط.
 * 2) BeforeAfter: مقارنة قبل/بعد بمزلاج (لمس + لوحة مفاتيح).
 * 3) TeacherFlipCard: بطاقة مدرس قابلة للقلب بالنقر/التركيز.
 * كلها تحترم prefers-reduced-motion وداكن/فاتح عبر متغيرات --nz-*.
 */

const MAX_TILT = 3.5; // درجات — خفيف جدًا بالتصميم

export function TiltWrap({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const raf = useRef(0);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    // ماوس فقط: لا لمس ولا قلم، ولا حركة مخفّضة، ولا أجهزة بلا hover
    if (e.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia("(hover: hover) and (pointer: fine)").matches
    )
      return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      const px = (clientX - r.left) / r.width - 0.5;
      const py = (clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--p3-ry", `${(-px * MAX_TILT * 2).toFixed(2)}deg`);
      el.style.setProperty("--p3-rx", `${(py * MAX_TILT * 2).toFixed(2)}deg`);
    });
  };

  const reset = () => {
    cancelAnimationFrame(raf.current);
    ref.current?.style.setProperty("--p3-rx", "0deg");
    ref.current?.style.setProperty("--p3-ry", "0deg");
  };

  return (
    <div ref={ref} className="nz-p3-tilt" onPointerMove={onMove} onPointerLeave={reset}>
      {children}
    </div>
  );
}

const BEFORE = [
  "ملفات وروابط متبعترة في كل حتة",
  "مش عارف تبدأ منين ولا الخطوة الجاية إيه",
  "نفس الأخطاء بتتكرر ومش متجمعة في مكان",
  "مراجعة آخر لحظة من غير خطة",
];
const AFTER = [
  "كل موادك مفتوحة حسب صفك ونظامك وشعبتك",
  "رحلة خطوة بخطوة: عارف أنت فين والجاي إيه",
  "أخطاؤك متجمعة في مكان واحد عشان تثبّتها",
  "شرح واضح بعد كل إجابة في بنك الأسئلة",
];

export function BeforeAfter() {
  // pos = نسبة ظهور «قبل» من جهة البداية (اليمين في RTL)
  const [pos, setPos] = useState(50);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const setFromX = (clientX: number) => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    const pct = ((r.right - clientX) / r.width) * 100;
    setPos(Math.min(96, Math.max(4, pct)));
  };

  return (
    <div className="nz-p3-ba-wrap">
      <div
        ref={boxRef}
        className="nz-p3-ba"
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          setFromX(e.clientX);
        }}
        onPointerMove={(e) => dragging.current && setFromX(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {/* بعد: الطبقة الأساسية */}
        <div className="nz-p3-ba-panel nz-p3-ba-after">
          <b className="nz-p3-ba-tag">رحلة منظمة في نظملي</b>
          <ul>
            {AFTER.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        {/* قبل: طبقة مقصوصة فوقها */}
        <div
          className="nz-p3-ba-panel nz-p3-ba-before"
          style={{ clipPath: `inset(0 0 0 ${100 - pos}%)` }}
          aria-hidden={pos < 12}
        >
          <b className="nz-p3-ba-tag">مذاكرة متفرقة</b>
          <ul>
            {BEFORE.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div className="nz-p3-ba-line" style={{ insetInlineStart: `${pos}%` }} aria-hidden="true">
          <span className="nz-p3-ba-grip">⇔</span>
        </div>
        <input
          type="range"
          className="nz-p3-ba-range"
          min={4}
          max={96}
          step={1}
          value={Math.round(pos)}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label="مزلاج مقارنة: اسحب عشان تقارن المذاكرة المتفرقة برحلة منظمة في نظملي"
          aria-valuetext={`ظاهر ${Math.round(pos)}٪ من المذاكرة المتفرقة`}
        />
      </div>
      <p className="nz-p3-ba-hint">اسحب المزلاج — أو ركّز عليه واستخدم الأسهم — وقارن بنفسك.</p>
    </div>
  );
}

export function TeacherFlipCard() {
  const [flipped, setFlipped] = useState(false);
  return (
    <div
      className={`nz-p3-flip${flipped ? " is-flipped" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={flipped}
      aria-label={
        flipped
          ? "بطاقة المدرس والسنتر — الوجه الخلفي: مزايا الحضور والتصحيح والعمولات. اضغط للرجوع"
          : "بطاقة المدرس والسنتر — اضغط أو ركّز عشان تقلبها وتشوف مزايا الحضور والتصحيح والعمولات"
      }
      onClick={() => setFlipped((v) => !v)}
      onFocus={() => setFlipped(true)}
      onBlur={() => setFlipped(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setFlipped((v) => !v);
        }
      }}
    >
      <div className="nz-p3-flip-inner">
        <div className="nz-p3-flip-face nz-p3-flip-front" aria-hidden={flipped}>
          <b>للمدرس والسنتر</b>
          <p>حضور وتصحيح وعمولات — كل ده من لوحة واحدة، من غير ورق ولا لخبطة.</p>
          <span className="nz-p3-flip-cta">اضغط عشان تقلب الكارت وتشوف التفاصيل ↻</span>
        </div>
        <div className="nz-p3-flip-face nz-p3-flip-back" aria-hidden={!flipped}>
          <ul>
            <li>
              <b>حضور QR:</b> تسجيل حصة في ثواني ومتابعة الغياب أول بأول.
            </li>
            <li>
              <b>تصحيح ذكي:</b> راجع إجابات طلابك المكتوبة بخط اليد واعتمد الدرجات.
            </li>
            <li>
              <b>عمولات ثابتة:</b> 20 أو 60 أو 40 جنيهًا على أول اشتراك طالب يدخل بكود البرومو بتاعك.
            </li>
          </ul>
          <span className="nz-p3-flip-cta">اضغط للرجوع ↻</span>
        </div>
      </div>
    </div>
  );
}
