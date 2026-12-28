"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { SIDEBAR_ITEMS } from "@/components/dashboard/teacherSections";
import { isTypingTarget } from "@/lib/keyboard";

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
  const [remoteError, setRemoteError] = useState("");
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
        if (!open && isTypingTarget(event)) return;
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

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
      setRemoteError("");
      return;
    }
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/teacher/search?q=${encodeURIComponent(term)}`, {
          cache: "no-store",
        });
        const data = (await response.json().catch(() => ({}))) as {
          results?: SearchResult[];
          error?: string;
        };
        setRemote(response.ok && Array.isArray(data.results) ? data.results : []);
        // قفل المادة بيرجع 403 برسالة واضحة: تظهر زي ما هي بدل
        // «مفيش نتائج» المضللة، ومفيش نتيجة مادة تانية بتتعرض.
        setRemoteError(!response.ok && data.error ? data.error : "");
      } catch {
        setRemote([]);
        setRemoteError("");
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
          ? "fixed inset-x-3 top-16 z-[190] overflow-hidden rounded-[18px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] shadow-pop"
          : "absolute inset-x-0 top-[calc(100%+0.5rem)] z-[190] overflow-hidden rounded-[18px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] shadow-pop"
      }
      role="dialog"
      aria-label="بحث المدرس"
    >
      <div className="search border-b border-[light-dark(#e2e8f4,#263453)]">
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
          className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 rounded-none border-0 py-3 shadow-none focus:shadow-none"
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
              className="flex min-h-11 items-center gap-2.5 rounded-[12px] px-3 py-2 text-sm font-semibold text-[light-dark(#334155,#c3d2ea)] hover:bg-[light-dark(#f5f8fd,#16243f)] hover:text-[light-dark(#0a1e46,#f2f6ff)]"
            >
              <span className="nz-pill2 blue shrink-0">{result.kind}</span>
              <span className="min-w-0 flex-1 truncate">{result.label}</span>
              {result.hint ? <span className="shrink-0 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{result.hint}</span> : null}
            </Link>
          </li>
        ))}
        {results.length === 0 ? (
          <li className="px-3 py-4 text-sm text-[light-dark(#5d6d8c,#a9b8d2)]" role={remoteError ? "alert" : undefined}>
            {busy ? "بندور في بياناتك..." : remoteError || "مفيش نتائج مطابقة — جرّب كلمة تانية."}
          </li>
        ) : null}
      </ul>
      {busy ? (
        <p className="flex items-center gap-2 border-t border-[light-dark(#e2e8f4,#263453)] px-4 py-2 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]" role="status">
          <DemoIcon name="loader" size={13} className="animate-spin" aria-hidden="true" /> بندور في طلابك ومجموعاتك وتقييماتك...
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
          className="flex size-11 items-center justify-center rounded-[12px] text-white/85 hover:bg-white/10 hover:text-white"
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
