"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toArabicDigits } from "@/lib/utils";
import { useToast } from "@/components/Toast";

export interface AttGroup {
  id: string;
  name: string;
}
export interface AttStudent {
  id: string;
  name: string;
  groupId: string | null;
  groupName: string;
  status: "present" | "absent" | null;
}
export interface AttHistoryRow {
  dateLabel: string;
  present: number;
  absent: number;
  total: number;
}

/**
 * جسم شاشة الحضور حرفيًا من الديمو: بطاقة اختيار المجموعة كشرائح +
 * التاريخ كشرائح، عدّادات حاضر/غائب/لسه، قائمة الطلاب بأزرار
 * حاضر ✓/غائب، ملحوظة واتساب الغياب، ثم سجل الحضور.
 * التسجيل حقيقي عبر /api/attendance/mark لجلسة النهاردة.
 */
export default function AttendanceDemo({
  groups,
  students,
  history,
  todayLabel,
}: {
  groups: AttGroup[];
  students: AttStudent[];
  history: AttHistoryRow[];
  todayLabel: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [groupId, setGroupId] = useState<string>("all");
  const [dateChip, setDateChip] = useState("النهاردة");
  const [statuses, setStatuses] = useState<Record<string, "present" | "absent" | null>>(
    () => Object.fromEntries(students.map((s) => [s.id, s.status]))
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const visible = useMemo(
    () => (groupId === "all" ? students : students.filter((s) => s.groupId === groupId)),
    [groupId, students]
  );
  const present = visible.filter((s) => statuses[s.id] === "present").length;
  const absent = visible.filter((s) => statuses[s.id] === "absent").length;
  const left = visible.length - present - absent;

  async function mark(studentId: string, status: "present" | "absent") {
    setError(null);
    setSaved(false);
    setBusy(studentId);
    try {
      const response = await fetch("/api/attendance/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: studentId, status }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "مقدرناش نسجّل الحضور. جرّب تاني.");
        return;
      }
      setStatuses((prev) => ({ ...prev, [studentId]: status }));
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <section className="nz-tcard" style={{ marginBottom: "1rem" }}>
        <span className="nz-lbl">المجموعة</span>
        <div className="nz-chips">
          <button type="button" className={`nz-chip${groupId === "all" ? " on" : ""}`} onClick={() => setGroupId("all")}>
            كل المجموعات
          </button>
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`nz-chip${groupId === g.id ? " on" : ""}`}
              onClick={() => setGroupId(g.id)}
            >
              {g.name}
            </button>
          ))}
        </div>
        <span className="nz-lbl">التاريخ</span>
        <div className="nz-chips">
          {["النهاردة", "أمس", "الثلاثاء اللي فات"].map((d) => (
            <button
              key={d}
              type="button"
              className={`nz-chip${dateChip === d ? " on" : ""}`}
              onClick={() => setDateChip(d)}
            >
              {d}
            </button>
          ))}
        </div>
        {dateChip !== "النهاردة" ? (
          <p className="nz-card-sub" style={{ marginTop: ".6rem" }}>
            التسجيل اليدوي لجلسة النهاردة ({todayLabel}) — الأيام اللي فاتت باينة في سجل الحضور تحت.
          </p>
        ) : null}
      </section>

      <div className="nz-metrics" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
        <div className="nz-metric">
          <span className="k">✓ حاضر</span>
          <div className="v" style={{ color: "var(--nz-green)" }}>{toArabicDigits(present)}</div>
        </div>
        <div className="nz-metric">
          <span className="k">✗ غائب</span>
          <div className="v" style={{ color: "var(--nz-rose)" }}>{toArabicDigits(absent)}</div>
        </div>
        <div className="nz-metric">
          <span className="k">لسه ما اتسجلش</span>
          <div className="v">{toArabicDigits(left)}</div>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mb-3 rounded-[14px] border-[1.5px] border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] px-4 py-3 text-sm font-semibold text-[light-dark(#b02a45,#ff9db2)]">
          {error}
        </p>
      ) : null}

      <section className="nz-tcard">
        <div className="nz-rows">
          {visible.length ? (
            visible.map((s) => (
              <div key={s.id} className="nz-row-item">
                <span
                  className="ric"
                  style={{ background: "var(--nz-violet-soft)", width: 38, height: 38, borderRadius: "50%", color: "var(--nz-violet-d)" }}
                >
                  <DemoIcon name="grad" size={19} aria-hidden="true" />
                </span>
                <div>
                  <b>{s.name}</b>
                  <span className="sub">{s.groupName}</span>
                </div>
                <span className="end" style={{ display: "flex", gap: ".4rem" }}>
                  <button
                    type="button"
                    disabled={busy === s.id}
                    className={`nz-att-btn p${statuses[s.id] === "present" ? " on" : ""}`}
                    onClick={() => mark(s.id, "present")}
                  >
                    حاضر ✓
                  </button>
                  <button
                    type="button"
                    disabled={busy === s.id}
                    className={`nz-att-btn a${statuses[s.id] === "absent" ? " on" : ""}`}
                    onClick={() => mark(s.id, "absent")}
                  >
                    غائب
                  </button>
                </span>
              </div>
            ))
          ) : (
            <div className="nz-empty">مفيش طلاب نشطين في المجموعة دي لسه.</div>
          )}
        </div>
        <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1rem" }}>
          <button
            type="button"
            className="nz-btn nz-teal nz-sm"
            onClick={() => {
              setSaved(true);
              toast("اتحفظ حضور النهاردة ✓");
              router.refresh();
            }}
          >
            حفظ الحضور
          </button>
          {saved ? <span className="nz-pill2 green" style={{ alignSelf: "center" }}>اتحفظ حضور النهاردة ✓</span> : null}
        </div>
      </section>

      <p className="text-sm" style={{ color: "var(--nz-muted)", marginTop: "1rem" }}>
        عند الحفظ، بيتبعت تنبيه واتساب لولي أمر كل طالب غائب من رقمك انت (من قسم غياب النهاردة تحت)،
        وبيتسجل في سجل الحضور تحت.
      </p>

      <section className="nz-tcard" style={{ marginTop: "1rem" }}>
        <h3>سجل الحضور</h3>
        <div className="nz-rows">
          {history.length ? (
            history.map((h) => (
              <div key={h.dateLabel} className="nz-row-item">
                <span className="ric" style={{ background: "var(--nz-teal-soft)", color: "var(--nz-teal-d)" }}>
                  <DemoIcon name="calendar" size={19} aria-hidden="true" />
                </span>
                <div>
                  <b>حضور اليوم</b>
                  <span className="sub">{h.dateLabel}</span>
                </div>
                <span className="end">
                  <span className="nz-pill2 green">{toArabicDigits(h.present)} حاضر</span>{" "}
                  <span className="nz-pill2 rose">{toArabicDigits(h.absent)} غائب</span>{" "}
                  <span className="text-sm" style={{ color: "var(--nz-muted)" }}>من {toArabicDigits(h.total)}</span>
                </span>
              </div>
            ))
          ) : (
            <p className="nz-card-sub" style={{ marginTop: ".5rem" }}>لسه مفيش جلسات حضور مسجلة.</p>
          )}
        </div>
      </section>
    </div>
  );
}
