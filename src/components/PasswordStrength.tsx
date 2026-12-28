"use client";

/**
 * مؤشر قوة كلمة السر — إرشادي فقط، ما بيغيّرش أي قاعدة قبول:
 * القبول زي ما هو (8 حروف على الأقل)، والمؤشر بيساعد المستخدم
 * يختار كلمة أقوى أثناء الكتابة. بيظهر أول ما يبدأ يكتب.
 * خفيف بلا مكتبات، ألوانه من متغيرات الهوية (داكن/فاتح تلقائيًا).
 */

type Level = 1 | 2 | 3 | 4;

const LABELS: Record<Level, string> = {
  1: "ضعيفة",
  2: "متوسطة",
  3: "قوية",
  4: "ممتازة",
};

const COLORS: Record<Level, string> = {
  1: "var(--error)",
  2: "var(--amber)",
  3: "var(--secondary)",
  4: "var(--success)",
};

export function passwordChecks(password: string) {
  return [
    { label: "8 حروف على الأقل", ok: password.length >= 8 },
    { label: "حرف كبير وصغير", ok: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { label: "رقم", ok: /\d/.test(password) },
    { label: "رمز (!@#$…)", ok: /[^A-Za-z0-9]/.test(password) },
  ];
}

export function passwordLevel(password: string): Level {
  const checks = passwordChecks(password);
  const score = checks.filter((c) => c.ok).length;
  // أقصر من 8 تفضل «ضعيفة» مهما كان فيها تنويع.
  if (!checks[0].ok) return 1;
  return Math.max(1, Math.min(4, score)) as Level;
}

export default function PasswordStrength({
  password,
  id = "password-strength",
}: {
  password: string;
  id?: string;
}) {
  if (!password) return null;
  const level = passwordLevel(password);
  const checks = passwordChecks(password);
  const color = COLORS[level];

  return (
    <div id={id} className="nz-pw" data-level={level}>
      <style>{`
        .nz-pw{margin-top:.45rem}
        .nz-pw-bar{display:flex;gap:.3rem}
        .nz-pw-seg{height:.35rem;flex:1;border-radius:999px;background:rgb(var(--line));transition:background-color .25s var(--ease)}
        .nz-pw-row{display:flex;align-items:baseline;gap:.4rem;margin-top:.3rem;font-size:.8rem;line-height:1.5}
        .nz-pw-label{font-weight:700}
        .nz-pw-hint{color:rgb(var(--ink-muted))}
        .nz-pw-checks{list-style:none;margin:.25rem 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(8.5rem,1fr));gap:.1rem .8rem;font-size:.78rem;line-height:1.6}
        .nz-pw-checks li{color:rgb(var(--ink-muted));display:flex;align-items:center;gap:.35rem}
        .nz-pw-checks li::before{content:"○";font-size:.7rem;line-height:1}
        .nz-pw-checks li[data-ok="true"]{color:var(--success)}
        .nz-pw-checks li[data-ok="true"]::before{content:"✓";font-weight:700}
        @media (prefers-reduced-motion: reduce){.nz-pw-seg{transition:none}}
      `}</style>
      <div
        className="nz-pw-bar"
        role="meter"
        aria-label="قوة كلمة السر"
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={level}
        aria-valuetext={LABELS[level]}
      >
        {([1, 2, 3, 4] as Level[]).map((seg) => (
          <span
            key={seg}
            className="nz-pw-seg"
            style={seg <= level ? { background: color } : undefined}
          />
        ))}
      </div>
      <p className="nz-pw-row" aria-live="polite">
        <span>قوة كلمة السر:</span>
        <span className="nz-pw-label" style={{ color }}>
          {LABELS[level]}
        </span>
        {level < 4 ? (
          <span className="nz-pw-hint">— كمّل الإرشادات اللي تحت تبقى أقوى</span>
        ) : (
          <span className="nz-pw-hint">— كده تمام، كمّل تسجيلك</span>
        )}
      </p>
      <ul className="nz-pw-checks">
        {checks.map((check) => (
          <li key={check.label} data-ok={check.ok}>
            {check.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
