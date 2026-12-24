"use client";

import { useRef } from "react";

/**
 * خانات كود التحقق بشكل الديمو الحرفي (code-row): خانة لكل رقم،
 * تقدم تلقائي، رجوع بالمسح، ولصق الكود كله في أي خانة.
 * الديمو 4 خانات تجريبية والحقيقي 6 — الشكل نفسه.
 */
export default function CodeBoxes({
  code,
  onChange,
  disabled = false,
  autoFocus = false,
}: {
  code: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = code.padEnd(6, " ").split("");

  function setDigit(index: number, value: string) {
    const clean = value.replace(/\D/g, "");
    if (!clean) {
      const next = digits.slice();
      next[index] = " ";
      onChange(next.join("").replace(/ /g, ""));
      return;
    }
    if (clean.length > 1) {
      onChange(clean.slice(0, 6));
      refs.current[Math.min(clean.length, 6) - 1]?.focus();
      return;
    }
    const next = digits.slice();
    next[index] = clean;
    onChange(next.join("").replace(/ /g, ""));
    if (index < 5) refs.current[index + 1]?.focus();
  }

  return (
    <div className="code-row" dir="ltr">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el;
          }}
          maxLength={6}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          className="code-in"
          aria-label={`رقم ${index + 1}`}
          value={digit.trim()}
          autoFocus={autoFocus && index === 0}
          onChange={(e) => setDigit(index, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digit.trim() && index > 0) {
              refs.current[index - 1]?.focus();
            }
          }}
          disabled={disabled}
        />
      ))}
    </div>
  );
}
