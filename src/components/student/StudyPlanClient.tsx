"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";

interface Day {
  date: string;
  label: string;
  task: string;
  kind: string;
}

export default function StudyPlanClient({
  materials,
  planLabel,
  remaining,
}: {
  materials: { id: string; file_name: string }[];
  planLabel: string;
  remaining: number | null;
}) {
  const [subject, setSubject] = useState("");
  const [examOn, setExamOn] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [days, setDays] = useState<Day[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/student/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          exam_on: examOn,
          ...(materialId ? { material_id: materialId } : {}),
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; days?: Day[] } | null;
      if (!response.ok || !body?.days) {
        setError(body?.error ?? "مقدرناش نبني الخطة.");
        return;
      }
      setDays(body.days);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p role="alert" className="alert-error">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}

      <section className="panel p-5">
        <h2 className="text-base font-extrabold text-ink">خطة جديدة</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="plan-subject" className="label">المادة</label>
            <input
              id="plan-subject"
              className="input mt-1"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="مثال: فيزياء"
            />
          </div>
          <div>
            <label htmlFor="plan-exam" className="label">يوم الامتحان</label>
            <input
              id="plan-exam"
              type="date"
              className="input mt-1"
              value={examOn}
              onChange={(event) => setExamOn(event.target.value)}
            />
          </div>
        </div>
        {materials.length > 0 ? (
          <div className="mt-3">
            <label htmlFor="plan-material" className="label">من أنهي ملف؟</label>
            <select
              id="plan-material"
              className="input mt-1"
              value={materialId}
              onChange={(event) => setMaterialId(event.target.value)}
            >
              <option value="">كل ملفاتي</option>
              {materials.map((material) => (
                <option key={material.id} value={material.id}>
                  {material.file_name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <p className="mt-2 text-xs text-ink-muted">
          باقتك: {planLabel}
          {remaining === null ? " · الخطط بلا حد" : ` · باقي لك ${remaining} خطة`}
        </p>
        <button
          type="button"
          onClick={create}
          disabled={busy || subject.trim().length < 2 || !examOn}
          className="btn-primary mt-3 w-full"
        >
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
          اعمل الخطة
        </button>
      </section>

      {days ? (
        <section className="card p-5">
          <h2 className="text-sm font-bold text-ink">خطتك من النهارده للامتحان</h2>
          <ol className="mt-3 divide-y divide-line">
            {days.map((day) => (
              <li key={day.date} className="py-3 first:pt-0 last:pb-0">
                <p className="text-caption font-bold text-ink-muted">{day.label}</p>
                <p className="text-sm leading-7 text-ink-soft">{day.task}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}
