"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bell, BookOpenCheck, NotebookPen, Search, UserRound, X, type LucideIcon } from "lucide-react";
import { STUDENT_SECTIONS } from "@/components/student/StudentSections";
import { ToneTile, type Tone } from "@/components/student/StudentUI";

/**
 * بحث سريع موسّع (من الديمو): زر في الهيدر واختصار Ctrl+K بيفتحوا
 * لوحة بحث فورية في كل أقسام الطالب وصفحاته الفرعية — تنقّل حقيقي
 * بس، بلا نتائج وهمية. الكتابة بتفلتر بالاسم والوصف.
 */
interface SearchTarget {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  tone: Tone;
}

const EXTRA_TARGETS: readonly SearchTarget[] = [
  { href: "/student/lessons", label: "دروسي", hint: "جدول دروسك في الأسبوع", icon: NotebookPen, tone: "teal" },
  { href: "/student/summaries", label: "ملخصاتي", hint: "ملخصاتك المحفوظة", icon: BookOpenCheck, tone: "violet" },
  { href: "/student/summaries/new", label: "ملخص جديد", hint: "لخّص ملف أو نص", icon: BookOpenCheck, tone: "blue" },
  { href: "/student/notifications", label: "الإشعارات", hint: "رسائل مدرسك", icon: Bell, tone: "blue" },
  { href: "/student/profile", label: "ملفي الدراسي", hint: "بيانات حسابك وكلمة السر", icon: UserRound, tone: "teal" },
  { href: "/student/track", label: "صفك وشعبتك", hint: "بيانات الصف المقفولة", icon: UserRound, tone: "violet" },
] as const;

const ALL_TARGETS: readonly SearchTarget[] = [
  ...STUDENT_SECTIONS.map((s) => ({ href: s.href, label: s.label, hint: s.hint, icon: s.icon, tone: s.tone })),
  ...EXTRA_TARGETS,
];

export default function StudentQuickSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const results = useMemo(() => {
    const needle = query.trim();
    if (!needle) return ALL_TARGETS;
    return ALL_TARGETS.filter(
      (target) => target.label.includes(needle) || target.hint.includes(needle)
    );
  }, [query]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex min-h-11 items-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-semibold text-ink-muted hover:bg-surface-muted hover:text-ink"
      >
        <Search size={17} aria-hidden="true" />
        <span className="hidden md:inline">ابحث في أقسامك…</span>
        <kbd dir="ltr" className="hidden rounded-md border border-line bg-surface-muted px-1.5 text-[11px] font-bold lg:inline">
          Ctrl K
        </kbd>
      </button>

      {open ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="بحث سريع في أقسامك">
          <div className="modal max-h-[85vh] overflow-y-auto !p-0">
            <div className="sticky top-0 flex items-center gap-2 border-b border-line bg-surface px-4 py-3">
              <Search size={18} aria-hidden="true" className="shrink-0 text-ink-muted" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="اكتب اسم القسم… بنك، معسكر، مدفوعات"
                aria-label="ابحث في أقسامك"
                className="min-h-11 w-full bg-transparent text-sm font-semibold text-ink outline-none placeholder:text-ink-muted"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="اقفل البحث"
                className="btn-ghost min-h-11 min-w-11 shrink-0 px-2"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {results.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm leading-7 text-ink-muted">
                مفيش قسم بالاسم ده. جرّب «بنك» أو «كويز» أو «معسكر».
              </p>
            ) : (
              <ul className="space-y-1 p-2">
                {results.map((target) => (
                  <li key={target.href}>
                    <Link
                      href={target.href}
                      onClick={() => setOpen(false)}
                      className="flex min-h-14 items-center gap-3 rounded-card px-3 py-2 hover:bg-surface-muted"
                    >
                      <ToneTile icon={target.icon} tone={target.tone} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-extrabold leading-6 text-ink">{target.label}</span>
                        <span className="block truncate text-caption leading-5 text-ink-muted">{target.hint}</span>
                      </span>
                      <ArrowLeft size={15} aria-hidden="true" className="shrink-0 text-ink-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
