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
      <div>
        <p className="text-sm font-semibold text-ink-soft">
          خلّصت {toArabicDigits(doneNow)} قسم من {toArabicDigits(state.reduce((sum, day) => sum + day.sections.length, 0))}
        </p>
        <div
          className="progress-track mt-2"
          role="progressbar"
          aria-valuenow={doneNow}
          aria-valuemin={0}
          aria-valuemax={state.reduce((sum, day) => sum + day.sections.length, 0)}
          aria-label="أقسام الأسبوع اللي خلصتها"
        >
          <div
            className="progress-fill"
            style={{
              width: `${state.reduce((sum, day) => sum + day.sections.length, 0) ? (doneNow / state.reduce((sum, day) => sum + day.sections.length, 0)) * 100 : 0}%`,
            }}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="alert-error">
          {error}
        </p>
      ) : null}
      {state.map((day, dayIndex) => (
        <section key={day.day} className="card-dense p-4">
          <h2 className="flex items-center gap-2.5 text-sm font-extrabold text-ink">
            <span aria-hidden="true" className="learning-path-node !size-8 text-xs" data-state={day.sections.length > 0 && day.sections.every((s) => s.done) ? "done" : "current"}>{toArabicDigits(dayIndex + 1)}</span>
            {day.label}
          </h2>
          {day.sections.length === 0 ? (
            <p className="mt-1 text-xs text-ink-muted">يوم راحة — مفيش أقسام عليه في خطتك.</p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {day.sections.map((section) => (
                <li key={section.key} className="flex min-h-12 items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 text-sm leading-7">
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
                        ? "btn min-h-11 shrink-0 bg-success-50 px-3 text-xs font-bold text-success-700"
                        : "btn-secondary shrink-0 px-3 text-xs"
                    }
                  >
                    {busy === section.key ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Check size={14} aria-hidden="true" />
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
