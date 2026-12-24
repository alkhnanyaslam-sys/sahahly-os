"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { SIDEBAR_ITEMS } from "@/components/dashboard/teacherSections";

interface SearchResult {
  kind: string;
  label: string;
  hint: string;
  href: string;
}

/**
 * بحث المدرس: أقسام اللوحة الستة عشر فورًا، وطلابه ومجموعاته وتقييماته
 * من /api/teacher/search (بياناته هو وبصلاحياته). Ctrl+K يفتحه.
 */
export default function TeacherSearch({
  permissions,
  compact = false,
}: {
  permissions: string[];
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<SearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const sections = SIDEBAR_ITEMS.filter((item) => permissions.includes(item.permission))
    .filter((item) => !query.trim() || item.label.includes(query.trim()))
    .map((item) => ({ kind: "قسم", label: item.label, hint: "", href: item.href }));
  const results = [...sections, ...remote].slice(0, 12);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  useEffect(() => {
    const term = query.trim();
    if (!open || term.length < 2) {
      setRemote([]);
      return;
    }
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/teacher/search?q=${encodeURIComponent(term)}`, {
          cache: "no-store",
        });
        const data = (await response.json().catch(() => ({}))) as { results?: SearchResult[] };
        setRemote(response.ok && Array.isArray(data.results) ? data.results : []);
      } catch {
        setRemote([]);
      } finally {
        setBusy(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  function go(href: string) {
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  const panel = open ? (
    <div
      className={
        compact
          ? "fixed inset-x-3 top-16 z-50 overflow-hidden rounded-panel border border-line bg-surface shadow-pop"
          : "absolute inset-x-0 top-[calc(100%+0.5rem)] z-50 overflow-hidden rounded-panel border border-line bg-surface shadow-pop"
      }
      role="dialog"
      aria-label="بحث المدرس"
    >
      <div className="search border-b border-line">
        <Search className="search-icon" aria-hidden="true" />
        <label htmlFor={compact ? "teacher-search-mobile" : "teacher-search"} className="sr-only">
          ابحث في أقسامك وطلابك ومجموعاتك وتقييماتك
        </label>
        <input
          id={compact ? "teacher-search-mobile" : "teacher-search"}
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && results[0]) go(results[0].href);
          }}
          placeholder="ابحث عن قسم أو طالب أو مجموعة أو تقييم..."
          className="input rounded-none border-0 py-3 shadow-none focus:shadow-none"
          autoComplete="off"
        />
      </div>
      <ul className="max-h-80 overflow-y-auto p-1.5" aria-live="polite">
        {results.map((result, index) => (
          <li key={`${result.kind}-${result.label}-${index}`}>
            <Link
              href={result.href}
              onClick={() => {
                setOpen(false);
                setQuery("");
              }}
              className="flex min-h-11 items-center gap-2.5 rounded-control px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-surface-muted hover:text-ink"
            >
              <span className="badge-primary shrink-0">{result.kind}</span>
              <span className="min-w-0 flex-1 truncate">{result.label}</span>
              {result.hint ? <span className="shrink-0 text-xs text-ink-muted">{result.hint}</span> : null}
            </Link>
          </li>
        ))}
        {results.length === 0 ? (
          <li className="px-3 py-4 text-sm text-ink-muted">
            {busy ? "بندور في بياناتك..." : "مفيش نتائج مطابقة — جرّب كلمة تانية."}
          </li>
        ) : null}
      </ul>
      {busy ? (
        <p className="flex items-center gap-2 border-t border-line px-4 py-2 text-xs text-ink-muted" role="status">
          <Loader2 size={13} className="animate-spin" aria-hidden="true" /> بندور في طلابك ومجموعاتك وتقييماتك...
        </p>
      ) : null}
    </div>
  ) : null;

  if (compact) {
    return (
      <div ref={boxRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label="بحث"
          aria-expanded={open}
          className="flex size-11 items-center justify-center rounded-control text-white/85 hover:bg-white/10 hover:text-white"
        >
          {open ? <X size={19} aria-hidden="true" /> : <Search size={19} aria-hidden="true" />}
        </button>
        {panel}
      </div>
    );
  }

  return (
    <div ref={boxRef} className="relative w-full max-w-md flex-1">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="ابحث في أقسامك وطلابك ومجموعاتك وتقييماتك"
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-control bg-white/[0.08] px-3.5 text-sm font-semibold text-white/60 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)] transition-colors hover:bg-white/[0.12] hover:text-white/85"
      >
        <Search size={17} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1 truncate text-start">ابحث عن قسم أو طالب أو مجموعة...</span>
        <kbd dir="ltr" className="hidden shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 font-latin text-[10px] font-bold text-white/60 xl:block">
          Ctrl K
        </kbd>
      </button>
      {panel}
    </div>
  );
}
