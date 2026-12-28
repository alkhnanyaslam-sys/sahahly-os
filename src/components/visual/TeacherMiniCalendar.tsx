import Link from "next/link";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { toArabicDigits } from "@/lib/utils";
import { WEEKDAY_LABELS, dayLabelAr, monthLabelAr, saturdayIndex } from "./dates";
import "./visual.css";

export interface CalendarEvent {
  /** مفتاح يوم القاهرة YYYY-MM-DD. */
  dateKey: string;
  kind: "group" | "deadline";
  label: string;
  sub?: string;
}

/**
 * تقويم مهام مصغر لشهر المدرس الحالي: علامات على أيام فيها حصص مجموعات
 * حقيقية (يوم المجموعة الأسبوعي) أو مواعيد تسليم تقييمات فعلية فقط،
 * وقائمة بأقرب الأحداث الجاية. مفيش أحداث = حالة فارغة صادقة.
 */
export default function TeacherMiniCalendar({
  year,
  month,
  todayKey,
  events,
  upcoming,
}: {
  year: number;
  /** 1–12 */
  month: number;
  todayKey: string;
  /** أحداث الشهر المعروض. */
  events: CalendarEvent[];
  /** أقرب أحداث قادمة (قد تتجاوز الشهر)، مرتبة بالتاريخ. */
  upcoming: CalendarEvent[];
}) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstKey = `${year}-${String(month).padStart(2, "0")}-01`;
  const blanks = saturdayIndex(firstKey);

  const byDay = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const list = byDay.get(event.dateKey) ?? [];
    list.push(event);
    byDay.set(event.dateKey, list);
  }

  const cells: ({ day: number; key: string } | null)[] = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => ({
      day: i + 1,
      key: `${year}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`,
    })),
  ];

  return (
    <section className="nz-tcard" aria-label="تقويم مهامك" style={{ marginTop: "1rem" }}>
      <div className="nz-card-head">
        <span className="h-ic" style={{ background: "var(--nz-teal-soft)", color: "var(--nz-teal-d)" }}>
          <DemoIcon name="calendar" size={22} />
        </span>
        <div>
          <h3>تقويم مهامك — {monthLabelAr(year, month)}</h3>
          <p className="nz-card-sub">حصص مجموعاتك ومواعيد تسليم تقييماتك، من جدولك الحقيقي.</p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(300px,100%),1fr))", gap: "1.2rem", alignItems: "start" }}>
        <div>
          <div className="nz-v2-cal" role="img" aria-label={`تقويم ${monthLabelAr(year, month)}: ${events.length} حدث مجدول هذا الشهر`}>
            {WEEKDAY_LABELS.map((label) => (
              <span className="dow" key={label} aria-hidden="true">{label.slice(0, 4)}</span>
            ))}
            {cells.map((cell, i) => {
              if (!cell) return <span key={`b${i}`} aria-hidden="true" />;
              const dayEvents = byDay.get(cell.key) ?? [];
              const kinds = [...new Set(dayEvents.map((e) => e.kind))];
              return (
                <span
                  key={cell.key}
                  aria-hidden="true"
                  className={`day${cell.key < todayKey ? " past" : ""}${cell.key === todayKey ? " today" : ""}${dayEvents.length ? " has" : ""}`}
                  title={dayEvents.length ? `${dayLabelAr(cell.key)}: ${dayEvents.map((e) => e.label).join("، ")}` : dayLabelAr(cell.key)}
                >
                  {toArabicDigits(cell.day)}
                  {kinds.length ? (
                    <span className="dots">
                      {kinds.map((kind) => (
                        <i key={kind} className={kind} />
                      ))}
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
          <div className="nz-v2-cal-legend" aria-hidden="true">
            <span><i style={{ background: "var(--nz-teal,#0bb39a)" }} />حصة مجموعة</span>
            <span><i style={{ background: "var(--nz-violet,#7b5cff)" }} />موعد تسليم تقييم</span>
            <span>المؤطر = النهاردة</span>
          </div>
        </div>

        <div>
          <h4 style={{ margin: "0 0 .6rem", fontSize: ".95rem" }}>أقرب اللي جاي</h4>
          {upcoming.length ? (
            <div className="nz-v2-up">
              {upcoming.slice(0, 4).map((event, i) => {
                const day = Number(event.dateKey.slice(8, 10));
                const monthName = new Intl.DateTimeFormat("ar-EG", { month: "long", timeZone: "UTC" }).format(
                  new Date(`${event.dateKey}T00:00:00Z`)
                );
                return (
                  <div className="ev" key={`${event.dateKey}-${event.label}-${i}`}>
                    <span className="dt" style={{ background: event.kind === "group" ? "var(--nz-teal,#0bb39a)" : "var(--nz-violet,#7b5cff)" }}>
                      <b>{toArabicDigits(day)}</b>
                      <span>{monthName}</span>
                    </span>
                    <span className="tx">
                      <b>{event.label}</b>
                      <span>
                        {event.dateKey === todayKey ? "النهاردة" : dayLabelAr(event.dateKey)}
                        {event.sub ? ` • ${event.sub}` : ""}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="nz-card-sub" style={{ lineHeight: 1.8 }}>
              مفيش حصص أو مواعيد تسليم مجدولة قريب. حدّد يوم ووقت حصص مجموعاتك من{" "}
              <Link href="/dashboard/groups" style={{ color: "var(--nz-blue)", fontWeight: 700 }}>قسم المجموعات</Link>،
              أو حط موعد تسليم لتقييم من{" "}
              <Link href="/dashboard/assessments" style={{ color: "var(--nz-blue)", fontWeight: 700 }}>التقييمات</Link>،
              وهتظهر هنا على طول.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
