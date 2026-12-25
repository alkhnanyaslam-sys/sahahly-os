"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import DemoIcon from "@/components/dashboard/DemoIcon";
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
        <DemoIcon name="search" size={18} className="search-icon" />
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
          placeholder="ابحث عن طالب، مجموعة، تقييم…"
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
          {open ? <DemoIcon name="x" size={19} /> : <DemoIcon name="search" size={19} />}
        </button>
        {panel}
      </div>
    );
  }

  return (
    <div ref={boxRef} className="relative order-10 w-full min-w-0 flex-1 basis-full sm:order-none sm:w-auto sm:basis-auto">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="ابحث في أقسامك وطلابك ومجموعاتك وتقييماتك"
        aria-expanded={open}
        className="nz-top-search w-full"
      >
        <DemoIcon name="search" size={18} className="shrink-0" />
        ابحث عن طالب، مجموعة، تقييم…
        <kbd dir="ltr">Ctrl + K</kbd>
      </button>
      {panel}
    </div>
  );
}
