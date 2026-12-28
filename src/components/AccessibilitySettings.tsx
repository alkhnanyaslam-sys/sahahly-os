"use client";

import { useEffect, useRef, useState } from "react";
import { DemoIcon } from "@/components/DemoIcon";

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
  /** تفضيلا الديمو الإضافيان (yA11yModal): تركيز واضح + تسطير الروابط. */
  focus?: boolean;
  links?: boolean;
};

const DEFAULTS: A11ySettings = {
  fontSize: "normal",
  contrast: "normal",
  motion: "auto",
  focus: false,
  links: false,
};

function apply(settings: A11ySettings) {
  const root = document.documentElement;
  if (settings.fontSize === "normal") delete root.dataset.fontSize;
  else root.dataset.fontSize = settings.fontSize;
  if (settings.contrast === "normal") delete root.dataset.contrast;
  else root.dataset.contrast = settings.contrast;
  if (settings.motion === "auto") delete root.dataset.motion;
  else root.dataset.motion = settings.motion;
  if (settings.focus) root.dataset.focus = "clear";
  else delete root.dataset.focus;
  if (settings.links) root.dataset.links = "underline";
  else delete root.dataset.links;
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
  variant = "default",
  listenShortcut = false,
}: {
  className?: string;
  hideLabel?: boolean;
  listenShortcut?: boolean;
  /** demo: زر «إمكانية الوصول» الشبحي + نافذة yA11yModal بنصوص الديمو. */
  variant?: "default" | "demo";
}) {
  const [isDark, setIsDark] = useState(false);
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<A11ySettings>(DEFAULTS);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const current = read();
    setSettings(current);
    apply(current);
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  useEffect(() => {
    if (!listenShortcut) return;
    const onOpen = () => setOpen(true);
    window.addEventListener("nazemly:open-a11y", onOpen);
    return () => window.removeEventListener("nazemly:open-a11y", onOpen);
  }, [listenShortcut]);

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


  if (variant === "demo") {
    const toggleDark = () => {
      const next = !document.documentElement.classList.contains("dark");
      document.documentElement.classList.toggle("dark", next);
      document.cookie = `nazemly-theme=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
      window.dispatchEvent(new Event("nazemly:theme-change"));
      setIsDark(next);
    };
    const switchRow = (
      label: string,
      desc: string,
      on: boolean,
      onToggle: () => void
    ) => (
      <div className="nz-pref-row">
        <div>
          <b>{label}</b>
          <span>{desc}</span>
        </div>
        <button
          type="button"
          className={`nz-switch${on ? " nz-on" : ""}`}
          role="switch"
          aria-checked={on}
          aria-label={label}
          onClick={onToggle}
        />
      </div>
    );
    return (
      <>
        <button
          type="button"
          className={`nz-ghost-btn ${className}`}
          aria-label="إمكانية الوصول"
          aria-haspopup="dialog"
          onClick={() => {
            setIsDark(document.documentElement.classList.contains("dark"));
            setOpen(true);
          }}
        >
          <DemoIcon name="eye" size={17} /> إمكانية الوصول
        </button>
        {open ? (
          <div
            className="fixed inset-0 z-[190] grid place-items-center overflow-y-auto bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="إمكانية الوصول"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-[720px] rounded-[20px] bg-surface p-6 text-ink shadow-raised"
              onClick={(event) => event.stopPropagation()}
            >
              <h3 className="flex items-center gap-2 text-lg font-extrabold">
                <DemoIcon name="eye" size={20} /> إمكانية الوصول
              </h3>
              <p className="mt-2 leading-[1.85] text-ink-muted">
                ظبط العرض على راحتك. التفضيلات بتتحفظ على نفس الجهاز والمتصفح،
                وبتفضل شغالة لما ترجع.
              </p>
              <div className="mt-2">
                <div className="nz-pref-row">
                  <div>
                    <b>حجم الخط</b>
                    <span>كبّر النص في المنصة كلها.</span>
                  </div>
                  <div className="nz-seg" role="group" aria-label="حجم الخط">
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
                        className={settings.fontSize === value ? "nz-on" : undefined}
                        aria-pressed={settings.fontSize === value}
                        onClick={() => update({ ...settings, fontSize: value })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {switchRow(
                  "تباين عالٍ",
                  "نص وحدود أوضح في الوضعين النهاري والليلي.",
                  settings.contrast === "high",
                  () =>
                    update({
                      ...settings,
                      contrast: settings.contrast === "high" ? "normal" : "high",
                    })
                )}
                {switchRow(
                  "تقليل الحركة",
                  "إيقاف الحركات والانتقالات غير الضرورية.",
                  settings.motion === "reduce",
                  () =>
                    update({
                      ...settings,
                      motion: settings.motion === "reduce" ? "auto" : "reduce",
                    })
                )}
                {switchRow(
                  "تركيز واضح بلوحة المفاتيح",
                  "إطار ذهبي كبير حوالين العنصر المحدد بـ Tab.",
                  settings.focus === true,
                  () => update({ ...settings, focus: !settings.focus })
                )}
                {switchRow(
                  "تسطير الروابط",
                  "إظهار خط تحت الروابط عشان تتميز عن النص.",
                  settings.links === true,
                  () => update({ ...settings, links: !settings.links })
                )}
                {switchRow(
                  "الوضع الليلي",
                  "مريح للمذاكرة بالليل، وبيتحفظ مع جلستك.",
                  isDark,
                  toggleDark
                )}
              </div>
              <h3 className="mt-4 text-base font-extrabold">اختصارات أساسية</h3>
              <div className="nz-shortcuts">
                <div><kbd>Ctrl + K</kbd> بحث سريع</div>
                <div><kbd>Alt + A</kbd> إمكانية الوصول</div>
                <div><kbd>Alt + S</kbd> حالة الخدمة والدعم</div>
                <div><kbd>Alt + V</kbd> شرح المنصة</div>
                <div><kbd>Alt + I</kbd> تثبيت التطبيق</div>
                <div><kbd>Esc</kbd> إغلاق النافذة</div>
                <div><kbd>Tab</kbd> التنقل بين الأزرار</div>
                <div><kbd>Space</kbd> تشغيل / إيقاف الشرح (والمشغل محدد)</div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <button type="button" className="nz-btn" onClick={() => setOpen(false)}>
                  تمام، طبّق وكمّل
                </button>
                <button
                  type="button"
                  className="nz-ghost-btn"
                  onClick={() => update({ ...DEFAULTS })}
                >
                  إعادة التفضيلات للافتراضي
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </>
    );
  }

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
        <DemoIcon name="accessibility" size={18} />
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
              <DemoIcon name="x" size={17} />
            </button>
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-caption font-bold text-ink-soft">
            <DemoIcon name="type" size={15} /> حجم الخط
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
            <DemoIcon name="contrast" size={15} /> التباين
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
            <DemoIcon name="accessibility" size={15} /> الحركة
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
