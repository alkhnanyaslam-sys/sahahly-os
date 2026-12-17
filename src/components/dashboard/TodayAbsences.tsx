"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserX } from "lucide-react";
import { formatDateAr } from "@/lib/utils";
import { attendanceDraft } from "@/lib/whatsapp-link";
import WhatsAppAction from "@/components/dashboard/WhatsAppAction";

export interface AbsenceRow {
  attendanceId: string;
  studentName: string;
  studentCode: string;
  parentPhone: string | null;
}

export interface PickableStudent {
  id: string;
  name: string;
  studentCode: string;
}

export default function TodayAbsences({
  dateLabel,
  rows,
  students,
}: {
  dateLabel: string;
  rows: AbsenceRow[];
  students: PickableStudent[];
}) {
  const router = useRouter();
  const [studentId, setStudentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function markAbsent() {
    if (!studentId) {
      setError("اختار الطالب الأول.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const response = await fetch("/api/attendance/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: studentId, status: "absent" }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "مقدرناش نسجّل الغياب. جرّب تاني.");
        return;
      }
      setStudentId("");
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card overflow-hidden" aria-label="غياب النهاردة">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-ink">غياب النهاردة</h2>
          <p className="mt-1 text-xs leading-6 text-ink-muted">
            سجّل الغياب، وبعدها ابعت لولي الأمر رسالة واتساب من عندك بسؤال عن السبب.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <label htmlFor="absent-student" className="text-xs font-semibold text-ink-soft">
            الطالب
            <select
              id="absent-student"
              className="input mt-1 w-full min-w-44"
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
            >
              <option value="">اختار طالب</option>
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name} — {student.studentCode}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn-secondary" onClick={markAbsent} disabled={busy}>
            <UserX size={16} aria-hidden="true" />
            سجّل غياب
          </button>
        </div>
      </div>

      {error ? <p className="px-5 pt-3 text-sm text-danger-700">{error}</p> : null}

      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((row) => (
            <li key={row.attendanceId} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <div className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{row.studentName}</span>
                <span dir="ltr" className="font-latin block text-right text-[11px] tracking-wider text-ink-muted">
                  {row.studentCode}
                </span>
              </div>
              <WhatsAppAction
                phone={row.parentPhone}
                compact
                message={attendanceDraft({ studentName: row.studentName, dateLabel })}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-ink-muted">
          مفيش غياب مسجل النهاردة ({dateLabel}).
        </p>
      )}
    </section>
  );
}
