"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { attendanceDraft, renderTemplate } from "@/lib/whatsapp-link";
import WhatsAppAction from "@/components/dashboard/WhatsAppAction";
import WhatsAppQueueSender from "@/components/dashboard/WhatsAppQueueSender";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";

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
  absenceTemplate = null,
  teacherWhatsappNumber,
}: {
  dateLabel: string;
  rows: AbsenceRow[];
  students: PickableStudent[];
  absenceTemplate?: string | null;
  teacherWhatsappNumber?: string | null;
}) {
  const absenceMessage = (studentName: string) =>
    renderTemplate(
      absenceTemplate,
      { student: studentName, date: dateLabel },
      attendanceDraft({ studentName, dateLabel })
    );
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
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
    <SectionCard
      title="غياب النهاردة"
      subtitle="سجّل الغياب، وبعدها ابعت لولي الأمر رسالة واتساب من عندك بسؤال عن السبب"
      icon="userX"
      tone="danger"
      ariaLabel="غياب النهاردة"
      action={
        <div className="flex flex-wrap items-end gap-2">
          <label htmlFor="absent-student" className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
            الطالب
            <select
              id="absent-student"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full min-w-44"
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
          <button type="button" className="nz-ghost-btn" onClick={markAbsent} disabled={busy}>
            <DemoIcon name="userX" size={16} aria-hidden="true" />
            سجّل غياب
          </button>
        </div>
      }
    >
      {rows.length ? (
        <p className="px-4 pt-3 sm:px-5">
          <StatusPill tone="danger">{toArabicDigits(rows.length)} غايب النهاردة</StatusPill>
        </p>
      ) : null}

      {error ? <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)] m-4 mb-0">{error}</p> : null}

      {rows.length ? (
        <ul className="divide-y divide-[light-dark(#edf1f8,#1b2947)]">
          {rows.map((row) => (
            <li key={row.attendanceId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <AvatarInitials name={row.studentName} tone="danger" />
                <div className="min-w-0">
                  <span className="block text-sm font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{row.studentName}</span>
                  <span dir="ltr" className="font-latin block text-right text-xs tracking-wider text-[light-dark(#5d6d8c,#a9b8d2)]">
                    {row.studentCode}
                  </span>
                </div>
              </div>
              <WhatsAppAction
                phone={row.parentPhone}
                compact
                message={absenceMessage(row.studentName)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon="userX" tone="teal" title={`مفيش غياب مسجل النهاردة (${dateLabel})`} body="أول ما تسجّل غياب، الطالب يظهر هنا مع زر واتساب ولي أمره." />
      )}
    </SectionCard>
    {rows.length > 1 ? (
      <WhatsAppQueueSender
        teacherWhatsappNumber={teacherWhatsappNumber}
        title="ابعت تنبيه الغياب لأولياء الأمور واحدًا تلو الآخر"
        items={rows.map((row) => ({
          id: row.attendanceId,
          studentName: row.studentName,
          parentPhone: row.parentPhone,
          message: absenceMessage(row.studentName),
        }))}
      />
    ) : null}
    </div>
  );
}
