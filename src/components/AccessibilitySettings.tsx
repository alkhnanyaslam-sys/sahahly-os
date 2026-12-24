"use client";

import { useEffect, useRef, useState } from "react";
import { Accessibility, Contrast, PersonStanding, Type, X } from "lucide-react";

/**
 * إعدادات إتاحة محفوظة محليًا وتُطبق فعليًا على <html>:
 * خط أكبر (data-font-size)، تباين عالٍ (data-contrast)،
 * تقليل حركة (data-motion). سكربت layout بيقرأها قبل الرسم فمفيش وميض،
 * والتركيز بلوحة المفاتيح له حلقة واضحة من globals.css دائمًا.
 */
export const A11Y_STORAGE_KEY = "nazemly-a11y";

type A11ySettings = {
  fontSize: "normal" | "large" | "xlarge";
  contrast: "normal" | "high";
  motion: "auto" | "reduce";
};

const DEFAULTS: A11ySettings = { fontSize: "normal", contrast: "normal", motion: "auto" };

function apply(settings: A11ySettings) {
  const root = document.documentElement;
  if (settings.fontSize === "normal") delete root.dataset.fontSize;
  else root.dataset.fontSize = settings.fontSize;
  if (settings.contrast === "normal") delete root.dataset.contrast;
  else root.dataset.contrast = settings.contrast;
  if (settings.motion === "auto") delete root.dataset.motion;
  else root.dataset.motion = settings.motion;
}

function read(): A11ySettings {
  try {
    const raw = window.localStorage.getItem(A11Y_STORAGE_KEY);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<A11ySettings>) };
  } catch {
    return DEFAULTS;
  }
}

export default function AccessibilitySettings({
  className = "",
  hideLabel = true,
}: {
  className?: string;
  hideLabel?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<A11ySettings>(DEFAULTS);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const current = read();
    setSettings(current);
    apply(current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  function update(next: A11ySettings) {
    setSettings(next);
    apply(next);
    try {
      window.localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // التخزين المحلي مقفول: الإعداد يفضل شغال لحد ما الصفحة تتقفل.
    }
  }

  const optionClass = (active: boolean) =>
    `inline-flex min-h-11 flex-1 items-center justify-center rounded-control border px-2 text-sm font-semibold transition-colors duration-200 ${
      active
        ? "border-brand bg-brand-soft text-brand-deep dark:bg-navy-800 dark:text-blue-200"
        : "border-line bg-surface text-ink-soft hover:bg-surface-muted hover:text-ink"
    }`;

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="إعدادات الإتاحة"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="إعدادات الإتاحة"
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-semibold text-ink-soft transition-colors duration-200 ease-smooth hover:bg-surface-muted hover:text-ink ${className}`}
      >
        <Accessibility size={18} aria-hidden="true" />
        {hideLabel ? <span className="sr-only">إعدادات الإتاحة</span> : <span>الإتاحة</span>}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="إعدادات الإتاحة"
          className="dropdown end-0 top-[calc(100%+0.5rem)] w-72 max-w-[calc(100vw-2rem)] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-extrabold text-ink">إعدادات الإتاحة</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="إغلاق إعدادات الإتاحة"
              className="flex size-11 items-center justify-center rounded-control text-ink-soft hover:bg-surface-muted hover:text-ink"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-caption font-bold text-ink-soft">
            <Type size={15} aria-hidden="true" /> حجم الخط
          </p>
          <div className="mt-1.5 flex gap-1.5" role="group" aria-label="حجم الخط">
            {(
              [
                ["normal", "عادي"],
                ["large", "كبير"],
                ["xlarge", "أكبر"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={settings.fontSize === value}
                onClick={() => update({ ...settings, fontSize: value })}
                className={optionClass(settings.fontSize === value)}
              >
                {label}
              </button>
            ))}
          </div>

          <p className="mt-4 flex items-center gap-1.5 text-caption font-bold text-ink-soft">
            <Contrast size={15} aria-hidden="true" /> التباين
          </p>
          <div className="mt-1.5 flex gap-1.5" role="group" aria-label="التباين">
            <button
              type="button"
              aria-pressed={settings.contrast === "normal"}
              onClick={() => update({ ...settings, contrast: "normal" })}
              className={optionClass(settings.contrast === "normal")}
            >
              عادي
            </button>
            <button
              type="button"
              aria-pressed={settings.contrast === "high"}
              onClick={() => update({ ...settings, contrast: "high" })}
              className={optionClass(settings.contrast === "high")}
            >
              تباين عالٍ
            </button>
          </div>

          <p className="mt-4 flex items-center gap-1.5 text-caption font-bold text-ink-soft">
            <PersonStanding size={15} aria-hidden="true" /> الحركة
          </p>
          <div className="mt-1.5 flex gap-1.5" role="group" aria-label="الحركة">
            <button
              type="button"
              aria-pressed={settings.motion === "auto"}
              onClick={() => update({ ...settings, motion: "auto" })}
              className={optionClass(settings.motion === "auto")}
            >
              تلقائية
            </button>
            <button
              type="button"
              aria-pressed={settings.motion === "reduce"}
              onClick={() => update({ ...settings, motion: "reduce" })}
              className={optionClass(settings.motion === "reduce")}
            >
              تقليل الحركة
            </button>
          </div>

          <p className="mt-4 text-xs leading-6 text-ink-muted">
            اختياراتك بتتحفظ على جهازك وبتتطبق على كل شاشات نظملي. التنقل بلوحة المفاتيح
            شغال دائمًا وحلقة التركيز واضحة.
          </p>
        </div>
      ) : null}
    </div>
  );
}
