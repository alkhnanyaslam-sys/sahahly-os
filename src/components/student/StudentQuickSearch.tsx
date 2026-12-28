"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";
import { STUDENT_SECTIONS } from "@/components/student/StudentSections";
import ModalPortal from "@/components/ModalPortal";

/**
 * بحث سريع موسّع (من الديمو): زر في الهيدر واختصار Ctrl+K بيفتحوا
 * لوحة بحث فورية في كل أقسام الطالب وصفحاته الفرعية — تنقّل حقيقي
 * بس، بلا نتائج وهمية. الكتابة بتفلتر بالاسم والوصف.
 */
interface SearchTarget {
  href: string;
  label: string;
  hint: string;
  demoIcon: DemoIconName;
}

const EXTRA_TARGETS: readonly SearchTarget[] = [
  { href: "/student/lessons", label: "دروسي", hint: "جدول دروسك في الأسبوع", demoIcon: "play" },
  { href: "/student/summaries", label: "ملخصاتي", hint: "ملخصاتك المحفوظة", demoIcon: "doc" },
  { href: "/student/summaries/new", label: "ملخص جديد", hint: "لخّص ملف أو نص", demoIcon: "doc" },
  { href: "/student/notifications", label: "الإشعارات", hint: "رسائل مدرسك", demoIcon: "bell" },
  { href: "/student/profile", label: "ملفي الدراسي", hint: "بيانات حسابك وكلمة السر", demoIcon: "grad" },
  { href: "/student/track", label: "صفك وشعبتك", hint: "بيانات الصف المقفولة", demoIcon: "grad" },
] as const;

const ALL_TARGETS: readonly SearchTarget[] = [
  ...STUDENT_SECTIONS.map((s) => ({ href: s.href, label: s.label, hint: s.hint, demoIcon: s.demoIcon })),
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
        className="top-search"
      >
        <DemoIcon name="search" />
        ابحث عن درس، موضوع، أو مهارة…
        <kbd>Ctrl + K</kbd>
      </button>

      {open ? (
        <ModalPortal scopeClass="student-exact" onClose={() => setOpen(false)}>
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-label="بحث سريع في أقسامك"
          onClick={() => setOpen(false)}
        >
          <div className="modal search-modal" onClick={(event) => event.stopPropagation()}>
            <div className="shead">
              <DemoIcon name="search" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="دور على قسم… مثال: بنك الأسئلة، أخطائي"
                aria-label="بحث"
              />
              <kbd>Esc</kbd>
            </div>
            <div style={{ maxHeight: "62vh", overflowY: "auto", padding: ".4rem 0" }}>
              {results.length === 0 ? (
                <div className="empty">
                  <span className="eic" aria-hidden="true"><DemoIcon name="search" /></span>
                  مفيش قسم بالاسم ده. جرّب «بنك» أو «كويز» أو «معسكر».
                </div>
              ) : (
                results.map((target) => (
                  <Link
                    key={target.href}
                    href={target.href}
                    onClick={() => setOpen(false)}
                    className="cmd"
                    style={{ textDecoration: "none", color: "var(--d-ink)" }}
                  >
                    <DemoIcon name={target.demoIcon} />
                    <span>
                      {target.label}
                      <span className="small muted" style={{ display: "block", fontWeight: 600 }}>
                        {target.hint}
                      </span>
                    </span>
                    <span className="tag pill blue">طالب</span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      ) : null}
    </>
  );
}
