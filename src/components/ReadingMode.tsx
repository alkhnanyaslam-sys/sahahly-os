"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { DemoIcon } from "@/components/DemoIcon";
import { toArabicDigits } from "@/lib/utils";

/**
 * وضع قراءة الدرس/الملخص: حجم خط وتباعد أسطر لنص القراءة بس،
 * محفوظ محليًا في مفتاح مستقل تمامًا عن إعدادات الإتاحة العامة
 * (nazemly-a11y) فلا يغيّرها ولا يتغيّر بها؛ الافتراضي (١/١) هو
 * شكل الديمو المعتمد حرفيًا، والتكبير العام من الإتاحة يركب فوقه
 * لأنه مبني على rem.
 */
export const READING_STORAGE_KEY = "nazemly-reading";
const READING_EVENT = "nazemly:reading-change";

const FONT_SCALES = [0.9, 1, 1.1, 1.2, 1.35] as const;
const LINE_HEIGHTS = [
  { value: 0.92, label: "مضغوط" },
  { value: 1, label: "عادي" },
  { value: 1.15, label: "واسع" },
  { value: 1.3, label: "أوسع" },
] as const;

type ReadingPrefs = { fontScale: number; lineHeight: number };
const DEFAULTS: ReadingPrefs = { fontScale: 1, lineHeight: 1 };

function nearest(value: unknown, options: readonly number[], fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return options.reduce((best, option) =>
    Math.abs(option - value) < Math.abs(best - value) ? option : best
  );
}

function read(): ReadingPrefs {
  try {
    const raw = window.localStorage.getItem(READING_STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<ReadingPrefs>;
    return {
      fontScale: nearest(parsed.fontScale, FONT_SCALES, DEFAULTS.fontScale),
      lineHeight: nearest(
        parsed.lineHeight,
        LINE_HEIGHTS.map((item) => item.value),
        DEFAULTS.lineHeight
      ),
    };
  } catch {
    return DEFAULTS;
  }
}

const btnClass =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-line bg-surface px-3 text-sm font-semibold text-ink-soft transition-colors duration-200 hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
const segClass = (active: boolean) =>
  `inline-flex min-h-11 items-center justify-center rounded-control border px-2.5 text-sm font-semibold transition-colors duration-200 ${
    active
      ? "border-brand bg-brand-soft text-brand-deep dark:bg-navy-800 dark:text-blue-200"
      : "border-line bg-surface text-ink-soft hover:bg-surface-muted hover:text-ink"
  }`;

export default function ReadingShell({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<ReadingPrefs>(DEFAULTS);

  useEffect(() => {
    setPrefs(read());
    const sync = () => setPrefs(read());
    window.addEventListener(READING_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(READING_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function update(next: ReadingPrefs) {
    setPrefs(next);
    try {
      if (next.fontScale === DEFAULTS.fontScale && next.lineHeight === DEFAULTS.lineHeight) {
        window.localStorage.removeItem(READING_STORAGE_KEY);
      } else {
        window.localStorage.setItem(READING_STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // التخزين المحلي مقفول: التفضيل يفضل شغال لحد ما الصفحة تتقفل.
    }
    window.dispatchEvent(new Event(READING_EVENT));
  }

  const fontIndex = FONT_SCALES.indexOf(
    prefs.fontScale as (typeof FONT_SCALES)[number]
  );
  const isDefault =
    prefs.fontScale === DEFAULTS.fontScale && prefs.lineHeight === DEFAULTS.lineHeight;

  return (
    <div
      data-reading=""
      style={
        {
          "--reading-scale": prefs.fontScale,
          "--reading-leading": prefs.lineHeight,
        } as CSSProperties
      }
    >
      <div
        className="no-print mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-surface px-3 py-2"
        role="group"
        aria-label="وضع القراءة: حجم الخط وتباعد الأسطر"
      >
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
          <DemoIcon name="book" size={16} /> وضع القراءة
        </span>

        <span className="inline-flex items-center gap-1.5" role="group" aria-label="حجم خط القراءة">
          <button
            type="button"
            className={btnClass}
            aria-label="تصغير خط القراءة"
            disabled={fontIndex <= 0}
            onClick={() =>
              update({ ...prefs, fontScale: FONT_SCALES[Math.max(0, fontIndex - 1)] })
            }
          >
            <span aria-hidden="true" className="text-xs font-extrabold">أ−</span>
          </button>
          <span className="min-w-12 text-center text-sm font-semibold text-ink-soft" aria-live="polite">
            {toArabicDigits(Math.round(prefs.fontScale * 100))}٪
          </span>
          <button
            type="button"
            className={btnClass}
            aria-label="تكبير خط القراءة"
            disabled={fontIndex >= FONT_SCALES.length - 1}
            onClick={() =>
              update({
                ...prefs,
                fontScale: FONT_SCALES[Math.min(FONT_SCALES.length - 1, fontIndex + 1)],
              })
            }
          >
            <span aria-hidden="true" className="text-base font-extrabold">أ+</span>
          </button>
        </span>

        <span className="inline-flex flex-wrap items-center gap-1.5" role="group" aria-label="تباعد أسطر القراءة">
          <span className="text-sm font-semibold text-ink-soft">تباعد الأسطر</span>
          {LINE_HEIGHTS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={segClass(prefs.lineHeight === item.value)}
              aria-pressed={prefs.lineHeight === item.value}
              onClick={() => update({ ...prefs, lineHeight: item.value })}
            >
              {item.label}
            </button>
          ))}
        </span>

        <button
          type="button"
          className={`${btnClass} ms-auto`}
          aria-label="إعادة ضبط وضع القراءة للافتراضي"
          disabled={isDefault}
          onClick={() => update({ ...DEFAULTS })}
        >
          <DemoIcon name="refresh" size={15} /> إعادة ضبط
        </button>
      </div>
      {children}
    </div>
  );
}
