"use client";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toArabicDigits } from "@/lib/utils";

export interface Section {
  key: string;
  title: string;
  groupLabel: string;
  day: number;
  done: boolean;
}

export default function ReviewWeekClient({ days }: { days: { day: number; label: string; sections: Section[] }[] }) {
  const [state, setState] = useState(days);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(dayIndex: number, section: Section) {
    setBusy(section.key);
    setError(null);
    const nextDone = !section.done;
    setState((prev) =>
      prev.map((day, index) =>
        index === dayIndex
          ? { ...day, sections: day.sections.map((s) => (s.key === section.key ? { ...s, done: nextDone } : s)) }
          : day
      )
    );
    try {
      const response = await fetch("/api/student/review-week/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section_key: section.key, done: nextDone }),
      });
      if (!response.ok) {
        setError("مقدرناش نحفظ التقدم. جرّب تاني.");
        setState((prev) =>
          prev.map((day, index) =>
            index === dayIndex
              ? { ...day, sections: day.sections.map((s) => (s.key === section.key ? { ...s, done: section.done } : s)) }
              : day
          )
        );
      }
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(null);
    }
  }

  const doneNow = state.reduce((sum, day) => sum + day.sections.filter((s) => s.done).length, 0);

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-ink-muted">
        خلّصت {toArabicDigits(doneNow)} قسم من {toArabicDigits(state.reduce((sum, day) => sum + day.sections.length, 0))}
      </p>
      {error ? (
        <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2 text-xs leading-6 text-danger-700">
          {error}
        </p>
      ) : null}
      {state.map((day, dayIndex) => (
        <section key={day.day} className="rounded-card border border-line bg-white p-4">
          <h2 className="text-sm font-bold text-ink">{day.label}</h2>
          {day.sections.length === 0 ? (
            <p className="mt-1 text-xs text-ink-muted">يوم راحة — مفيش أقسام عليه في خطتك.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {day.sections.map((section) => (
                <li key={section.key} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 text-xs leading-6">
                    <span className="font-semibold text-ink-soft">{section.groupLabel}</span>
                    <span className={section.done ? "text-ink-muted" : "text-ink-soft"}> · {section.title}</span>
                  </span>
                  <button
                    type="button"
                    disabled={busy === section.key}
                    onClick={() => toggle(dayIndex, section)}
                    aria-pressed={section.done}
                    className={
                      section.done
                        ? "inline-flex h-7 items-center gap-1 rounded-lg bg-owner-success-tint px-2 text-[11px] font-bold text-owner-success"
                        : "inline-flex h-7 items-center gap-1 rounded-lg border border-line px-2 text-[11px] font-bold text-ink-soft hover:bg-surface-muted"
                    }
                  >
                    {busy === section.key ? (
                      <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Check size={11} aria-hidden="true" />
                    )}
                    {section.done ? "تم" : "علّم"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="text-xs leading-6 text-ink-muted">
        الأقسام من مذكراتك: كل ملف بيتقسم لأجزاء وبتتوزع على أيام الأسبوع. عشان تملا الأيام الفاضية،
        ارفع ملفات أكتر في «موادي».
      </p>
    </div>
  );
}
