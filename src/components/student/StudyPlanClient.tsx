"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import Link from "next/link";
import DemoIcon from "@/components/student/DemoIcon";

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
    <div className="grid" style={{ gap: "1rem" }}>
      {error ? (
        <p role="alert" className="alert-error">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}

      <section className="card">
        <h3>خطة جديدة</h3>
        <div className="grid g2" style={{ marginTop: ".8rem" }}>
          <div>
            <label htmlFor="plan-subject" className="label">المادة</label>
            <input
              id="plan-subject"
              className="input"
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
              className="input"
              value={examOn}
              onChange={(event) => setExamOn(event.target.value)}
            />
          </div>
        </div>
        {materials.length > 0 ? (
          <div style={{ marginTop: ".8rem" }}>
            <label htmlFor="plan-material" className="label">من أنهي ملف؟</label>
            <select
              id="plan-material"
              className="input"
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
        <p className="small muted" style={{ marginTop: ".5rem" }}>
          باقتك: {planLabel}
          {remaining === null ? " · الخطط بلا حد" : ` · باقي لك ${remaining} خطة`}
        </p>
        <button
          type="button"
          onClick={create}
          disabled={busy || subject.trim().length < 2 || !examOn}
          className="btn block" style={{ marginTop: ".8rem" }}
        >
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
          اعمل الخطة
        </button>
      </section>

      {days ? (
        <section className="card" aria-label="خطتك من النهارده للامتحان">
          <div className="rows">
            {days.map((day, i) => (
              <div className="row-item" key={day.date}>
                <span className="ric" style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)" }}>
                  <DemoIcon name="calendar" />
                </span>
                <div>
                  <b>{day.label}</b>
                  <span className="sub">{day.task}</span>
                </div>
                <span className="end" style={{ display: "flex", gap: ".4rem", alignItems: "center" }}>
                  <span className={`pill ${i === 0 ? "blue" : "grey"}`}>{i === 0 ? "جارٍ" : "قادم"}</span>
                  <Link href="/student/bank" className="btn sm teal" style={{ textDecoration: "none" }}>
                    ابدأ جلسة
                  </Link>
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
