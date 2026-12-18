"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";

export interface LessonRow {
  id: string;
  subject: string;
  teacher_name: string | null;
  place: string | null;
  weekday: number;
  starts_at: string;
  duration_minutes: number;
}

const WEEKDAYS = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];

function timeLabel(value: string): string {
  const [hour, minute] = value.split(":").map(Number);
  const suffix = hour < 12 ? "ص" : "م";
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:${String(minute).padStart(2, "0")} ${suffix}`;
}

export default function LessonsManager({ initialLessons }: { initialLessons: LessonRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(initialLessons.length === 0);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/student/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: String(form.get("subject") ?? ""),
          teacher_name: String(form.get("teacher_name") ?? ""),
          place: String(form.get("place") ?? ""),
          weekday: Number(form.get("weekday") ?? 0),
          starts_at: String(form.get("starts_at") ?? "16:00"),
          duration_minutes: Number(form.get("duration_minutes") ?? 60),
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "مقدرناش نحفظ الدرس. جرّب تاني.");
        return;
      }
      setAdding(false);
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/student/lessons", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "مقدرناش نحذف الدرس.");
        return;
      }
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p role="alert" className="rounded-control border border-danger-100 bg-danger-50 px-3.5 py-2.5 text-sm text-danger-700">
          {error}
        </p>
      ) : null}

      {WEEKDAYS.map((day, index) => {
        const dayLessons = initialLessons.filter((lesson) => lesson.weekday === index);
        if (!dayLessons.length) return null;
        return (
          <section key={day} className="card px-4 py-3">
            <h2 className="text-sm font-extrabold text-ink">{day}</h2>
            <ul className="mt-2 space-y-2">
              {dayLessons.map((lesson) => (
                <li key={lesson.id} className="flex items-start justify-between gap-3 border-t border-line pt-2 first:border-0 first:pt-0">
                  <div>
                    <p className="text-sm font-bold text-ink">{lesson.subject}</p>
                    <p className="mt-0.5 text-xs leading-6 text-ink-muted">
                      {timeLabel(lesson.starts_at)} · {lesson.duration_minutes} دقيقة
                      {lesson.teacher_name ? ` · ${lesson.teacher_name}` : ""}
                      {lesson.place ? ` · ${lesson.place}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(lesson.id)}
                    disabled={busy}
                    className="flex size-8 items-center justify-center rounded-lg border border-line text-ink-muted transition-colors duration-200 ease-smooth hover:border-danger-100 hover:bg-danger-50 hover:text-danger-700"
                    aria-label={`احذف درس ${lesson.subject}`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {adding ? (
        <form onSubmit={add} className="card space-y-3 px-4 py-4">
          <h2 className="text-sm font-extrabold text-ink">أضف درس</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-bold text-ink-soft">المادة</span>
              <input name="subject" required maxLength={60} className="input mt-1 w-full" placeholder="رياضيات" />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-ink-soft">اسم المدرس</span>
              <input name="teacher_name" maxLength={60} className="input mt-1 w-full" placeholder="أ. محمد" />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-ink-soft">المكان</span>
              <input name="place" maxLength={80} className="input mt-1 w-full" placeholder="سنتر النور" />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-ink-soft">اليوم</span>
              <select name="weekday" className="input mt-1 w-full" defaultValue="0">
                {WEEKDAYS.map((day, index) => (
                  <option key={day} value={index}>{day}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-bold text-ink-soft">وقت البداية</span>
              <input name="starts_at" type="time" defaultValue="16:00" className="input mt-1 w-full" dir="ltr" />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-ink-soft">المدة (دقيقة)</span>
              <input name="duration_minutes" type="number" min={15} max={300} defaultValue={60} className="input mt-1 w-full" dir="ltr" />
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" disabled={busy} className="btn-primary px-4 py-2">
              {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
              احفظ الدرس
            </button>
            <button type="button" onClick={() => setAdding(false)} className="btn-secondary px-4 py-2">
              إلغاء
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="btn-primary px-4 py-2">
          <Plus size={14} aria-hidden="true" />
          أضف درس
        </button>
      )}
    </div>
  );
}
