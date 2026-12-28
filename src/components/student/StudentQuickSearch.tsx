"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";
import { STUDENT_SECTIONS } from "@/components/student/StudentSections";
import ModalPortal from "@/components/ModalPortal";
import { isTypingTarget } from "@/lib/keyboard";

/**
 * بحث فوري (عينة المرحلة 1): Ctrl+K بيفتح لوحة نتائج أثناء الكتابة
 * في أقسام الطالب ومواده الحقيقية (من تخصيصه، بلا أي تحميل أسئلة بنك —
 * اختيار مادة بيودي لبنك الأسئلة عند خطوة فصولها بس). تنقل بالأسهم
 * وEnter وEsc، ومطابقة عربية متسامحة (ة/ه، ي/ى، همزات، تشكيل).
 */
interface SearchTarget {
  href: string;
  label: string;
  hint: string;
  demoIcon: DemoIconName;
  tag: string;
}

const EXTRA_TARGETS: readonly SearchTarget[] = [
  { href: "/student/lessons", label: "دروسي", hint: "جدول دروسك في الأسبوع", demoIcon: "play", tag: "قسم" },
  { href: "/student/summaries", label: "ملخصاتي", hint: "ملخصاتك المحفوظة", demoIcon: "doc", tag: "قسم" },
  { href: "/student/summaries/new", label: "ملخص جديد", hint: "لخّص ملف أو نص", demoIcon: "doc", tag: "قسم" },
  { href: "/student/notifications", label: "الإشعارات", hint: "رسائل مدرسك", demoIcon: "bell", tag: "قسم" },
  { href: "/student/profile", label: "ملفي الدراسي", hint: "بيانات حسابك وكلمة السر", demoIcon: "grad", tag: "قسم" },
  { href: "/student/track", label: "صفك وشعبتك", hint: "بيانات الصف المقفولة", demoIcon: "grad", tag: "قسم" },
] as const;

function normalizeArabic(value: string): string {
  return value
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[إأآا]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .trim()
    .toLowerCase();
}

export default function StudentQuickSearch({ subjects = [] }: { subjects?: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const allTargets = useMemo<SearchTarget[]>(
    () => [
      ...subjects.map((subject) => ({
        href: `/student/bank?subject=${encodeURIComponent(subject)}`,
        label: subject,
        hint: "فصول المادة في بنك الأسئلة",
        demoIcon: "book" as DemoIconName,
        tag: "مادة",
      })),
      ...STUDENT_SECTIONS.map((s) => ({
        href: s.href,
        label: s.label,
        hint: s.hint,
        demoIcon: s.demoIcon,
        tag: "قسم",
      })),
      ...EXTRA_TARGETS,
    ],
    [subjects]
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        // البحث مقفول وبيكتب في حقل: ما نخطفش الكتابة. مفتوح: Ctrl+K يقفله.
        if (!open && isTypingTarget(event)) return;
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const results = useMemo(() => {
    const needle = normalizeArabic(query);
    if (!needle) return allTargets;
    const scored = allTargets
      .map((target) => {
        const label = normalizeArabic(target.label);
        const hint = normalizeArabic(target.hint);
        const score = label.startsWith(needle)
          ? 0
          : label.includes(needle)
            ? 1
            : hint.includes(needle)
              ? 2
              : -1;
        return { target, score };
      })
      .filter((item) => item.score >= 0)
      .sort((a, b) => a.score - b.score);
    return scored.map((item) => item.target);
  }, [query, allTargets]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function onInputKey(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((value) => Math.min(value + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((value) => Math.max(value - 1, 0));
    } else if (event.key === "Enter") {
      const target = results[active];
      if (target) {
        event.preventDefault();
        setOpen(false);
        router.push(target.href);
      }
    }
  }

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
          aria-label="بحث سريع في أقسامك وموادك"
          onClick={() => setOpen(false)}
        >
          <div className="modal search-modal" onClick={(event) => event.stopPropagation()}>
            <div className="shead">
              <DemoIcon name="search" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onInputKey}
                placeholder="دور على مادة أو قسم… مثال: فيزياء، بنك الأسئلة، أخطائي"
                aria-label="بحث"
                role="combobox"
                aria-expanded="true"
                aria-controls="student-quick-search-results"
                aria-activedescendant={
                  results[active] ? `student-quick-search-${active}` : undefined
                }
              />
              <kbd>Esc</kbd>
            </div>
            <div
              ref={listRef}
              id="student-quick-search-results"
              role="listbox"
              aria-label="نتائج البحث"
              style={{ maxHeight: "62vh", overflowY: "auto", padding: ".4rem 0" }}
            >
              {results.length === 0 ? (
                <div className="empty">
                  <span className="eic" aria-hidden="true"><DemoIcon name="search" /></span>
                  مفيش نتيجة بالاسم ده. جرّب اسم مادة من موادك أو «بنك» أو «كويز».
                </div>
              ) : (
                results.map((target, index) => (
                  <Link
                    key={target.href}
                    id={`student-quick-search-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={index === active}
                    href={target.href}
                    onClick={() => setOpen(false)}
                    onMouseEnter={() => setActive(index)}
                    className="cmd"
                    style={{
                      textDecoration: "none",
                      color: "var(--d-ink)",
                      background: index === active ? "var(--d-blue-soft)" : undefined,
                    }}
                  >
                    <DemoIcon name={target.demoIcon} />
                    <span>
                      {target.label}
                      <span className="small muted" style={{ display: "block", fontWeight: 600 }}>
                        {target.hint}
                      </span>
                    </span>
                    <span className={`tag pill ${target.tag === "مادة" ? "teal" : "blue"}`}>
                      {target.tag}
                    </span>
                  </Link>
                ))
              )}
            </div>
            <div
              className="small muted"
              style={{ padding: ".55rem 1.2rem", borderTop: "1px solid var(--d-line)" }}
            >
              ↑↓ للتنقل · Enter للفتح · Esc للإغلاق
            </div>
          </div>
        </div>
        </ModalPortal>
      ) : null}
    </>
  );
}
