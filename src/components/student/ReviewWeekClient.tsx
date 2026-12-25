"use client";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toArabicDigits } from "@/lib/utils";
import Link from "next/link";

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
    <div className="grid" style={{ gap: ".9rem" }}>
      <div>
        <p className="small" style={{ fontWeight: 600 }}>
          خلّصت {toArabicDigits(doneNow)} قسم من {toArabicDigits(state.reduce((sum, day) => sum + day.sections.length, 0))}
        </p>
        <div
          className="bar" style={{ marginTop: ".5rem" }}
          role="progressbar"
          aria-valuenow={doneNow}
          aria-valuemin={0}
          aria-valuemax={state.reduce((sum, day) => sum + day.sections.length, 0)}
          aria-label="أقسام الأسبوع اللي خلصتها"
        >
          <i
            style={{
              background: "var(--d-teal)",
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
      <div className="tbl-wrap">
        <table>
          <thead>
            <tr><th>الدرس</th><th>آخر مراجعة</th><th>المراجعة الجاية</th><th>قوة التثبيت</th><th></th></tr>
          </thead>
          <tbody>
            {state.flatMap((day, dayIndex) =>
              day.sections.length === 0
                ? [
                    <tr key={`rest-${day.day}`}>
                      <td><b>يوم راحة</b></td>
                      <td>—</td>
                      <td><span className="pill grey">{day.label}</span></td>
                      <td><span className="pill grey">راحة</span></td>
                      <td></td>
                    </tr>,
                  ]
                : day.sections.map((section) => (
                    <tr key={section.key}>
                      <td>
                        <b>{section.groupLabel}</b> — {section.title}
                      </td>
                      <td>{section.done ? "اتعلّم كمكتمل" : "لسه"}</td>
                      <td>
                        <span className={`pill ${dayIndex === 0 ? "amber" : "grey"}`}>{day.label}</span>
                      </td>
                      <td style={{ minWidth: 130 }}>
                        <div className="bar">
                          <i
                            style={{
                              width: section.done ? "100%" : "35%",
                              background: section.done ? "var(--d-green)" : "var(--d-amber)",
                            }}
                          />
                        </div>
                      </td>
                      <td>
                        <span style={{ display: "flex", gap: ".4rem", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            disabled={busy === section.key}
                            onClick={() => toggle(dayIndex, section)}
                            aria-pressed={section.done}
                            className="ghost-btn"
                          >
                            {busy === section.key ? (
                              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Check size={14} aria-hidden="true" />
                            )}
                            {section.done ? "تم" : "علّم"}
                          </button>
                          <Link href="/student/bank" className="ghost-btn" style={{ textDecoration: "none" }}>
                            راجع
                          </Link>
                        </span>
                      </td>
                    </tr>
                  ))
            )}
          </tbody>
        </table>
      </div>
      <p className="small muted">
        الأقسام من مذكراتك: كل ملف بيتقسم لأجزاء وبتتوزع على أيام الأسبوع. عشان تملا الأيام الفاضية،
        ارفع ملفات أكتر في «موادي».
      </p>
    </div>
  );
}
