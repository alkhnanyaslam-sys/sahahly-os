"use client";

import { countPhrase, STUDENTS } from "@/lib/arabic-count";
import { REPORT_DOCUMENT, REPORT_SCREEN } from "@/lib/report-copy";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  CheckCircle2,
  FileText,
  Printer,
  Search,
  UserRound,
  UserRoundX,
} from "lucide-react";
import type { AttendanceStatus } from "@/types/database";
import { formatNumber, formatPercentValue, formatShortDate, formatMonthLabel } from "@/lib/utils";
import FilterBar from "@/components/dashboard/FilterBar";

type AttendanceCounts = Record<AttendanceStatus, number>;

export interface StudentReportRow {
  studentId: string;
  name: string;
  studentCode: string;
  isActive: boolean;
  attendance: AttendanceCounts;
  totalSessions: number;
  paper: {
    title: string;
    submittedAt: string;
    href: string | null;
  } | null;
}

interface StudentReportsProps {
  month: string;
  monthLabel: string;
  currentMonthLabel: string;
  rows: StudentReportRow[];
  totals: {
    students: number;
    present: number;
    absent: number;
    papers: number;
  };
}

function attendanceRate(row: StudentReportRow) {
  if (row.totalSessions === 0) return null;
  const attended = row.attendance.present + row.attendance.late + row.attendance.makeup_session;
  return Math.round((attended / row.totalSessions) * 100);
}

/** آخر 12 شهرًا بصيغة YYYY-MM، الأحدث أولًا — قائمة عربية بدل حقل الشهر الأصلي. */
function monthChoices(current: string): string[] {
  const [year, month] = current.split("-").map(Number);
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(year!, (month ?? 1) - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export default function StudentReports({
  month,
  monthLabel,
  currentMonthLabel,
  rows,
  totals,
}: StudentReportsProps) {
  const monthChoicesList = monthChoices(month);
  const [search, setSearch] = useState("");
  const filteredRows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("ar");
    if (!term) return rows;
    return rows.filter(
      (row) =>
        row.name.toLocaleLowerCase("ar").includes(term) ||
        row.studentCode.toLocaleLowerCase("ar").includes(term)
    );
  }, [rows, search]);

  return (
    <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 print:hidden" aria-label="ملخص الشهر">
        <SummaryCard icon={UserRound} label={REPORT_SCREEN.cards.students} value={formatNumber(totals.students)} tone="sky" />
        <SummaryCard icon={CheckCircle2} label={REPORT_SCREEN.cards.present} value={formatNumber(totals.present)} tone="green" />
        <SummaryCard icon={UserRoundX} label={REPORT_SCREEN.cards.absent} value={formatNumber(totals.absent)} tone="rose" />
        <SummaryCard icon={FileText} label={REPORT_SCREEN.cards.papers} value={formatNumber(totals.papers)} tone="violet" />
      </section>

      <section className="card overflow-hidden print:hidden">
        <div className="flex flex-col gap-4 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-lg font-bold text-ink">{REPORT_SCREEN.heading(monthLabel)}</h2>
            <p className="mt-1 max-w-2xl text-xs leading-6 text-ink-muted">
              {REPORT_SCREEN.intro} اليوم اللي مفيش فيه سجل مش بيتحسب غياب.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <p className="text-xs text-ink-muted">
              {formatNumber(filteredRows.length)} من {countPhrase(rows.length, STUDENTS)} · {currentMonthLabel}
            </p>
            <button type="button" onClick={() => window.print()} className="btn-secondary no-print shrink-0">
              <Printer size={16} aria-hidden="true" />
              طباعة التقرير
            </button>
          </div>
        </div>

        <FilterBar columns={4} className="no-print bg-surface-muted">
          <div className="md:col-span-2">
            <label htmlFor="report-search" className="text-xs font-semibold text-ink-soft">
              بحث
              <span className="relative mt-1 block">
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  id="report-search"
                  className="input w-full pr-9"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="ابحث باسم الطالب أو الكود"
                />
              </span>
            </label>
          </div>
          <form action="/dashboard/reports" method="get" className="flex items-end gap-2 md:col-span-2">
            <label htmlFor="report-month" className="flex-1 text-xs font-semibold text-ink-soft">
              الشهر
              <select
                id="report-month"
                className="input mt-1 w-full"
                name="month"
                defaultValue={month}
              >
                {monthChoicesList.map((value) => (
                  <option key={value} value={value}>
                    {formatMonthLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn-secondary shrink-0">اعرض الشهر</button>
          </form>
        </FilterBar>

        {filteredRows.length ? (
          <div className="overflow-x-auto">
            <table className="table-clean min-w-[850px]">
              <thead>
                <tr>
                  <th>الطالب</th>
                  <th>حضر</th>
                  <th>غاب</th>
                  <th>تأخر</th>
                  <th>تعويضية</th>
                  <th>نسبة الحضور</th>
                  <th>أحدث ورقة إجابة</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const rate = attendanceRate(row);
                  return (
                    <tr key={row.studentId}>
                      <td>
                        <span className="block font-semibold text-ink">{row.name}</span>
                        <span dir="ltr" className="block text-right text-xs text-ink-muted">
                          {row.studentCode}
                          {!row.isActive ? ` · ${REPORT_SCREEN.inactive}` : ""}
                        </span>
                      </td>
                      <td className="font-semibold text-success-700">{formatNumber(row.attendance.present)}</td>
                      <td className="font-semibold text-danger-700">{formatNumber(row.attendance.absent)}</td>
                      <td>{formatNumber(row.attendance.late)}</td>
                      <td>{formatNumber(row.attendance.makeup_session)}</td>
                      <td>
                        {rate === null ? (
                          <span className="text-xs text-ink-muted">{REPORT_SCREEN.noRecords}</span>
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                              <span className="block h-full rounded-full bg-sky-600" style={{ width: `${rate}%` }} />
                            </span>
                            <span className="text-xs font-semibold text-ink-soft">
                              {formatPercentValue(rate)}
                            </span>
                          </span>
                        )}
                      </td>
                      <td>
                        {row.paper ? (
                          <div className="flex min-w-48 flex-col gap-1">
                            {row.paper.href ? (
                              <Link
                                href={row.paper.href}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800"
                              >
                                <FileText size={15} aria-hidden="true" />
                                <span className="max-w-48 truncate">{row.paper.title}</span>
                              </Link>
                            ) : (
                              <span className="text-sm font-semibold text-ink-soft">{row.paper.title}</span>
                            )}
                            <span className="text-xs text-ink-muted">{formatShortDate(row.paper.submittedAt)}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-muted">{REPORT_SCREEN.noPaper}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 py-14 text-center">
            <CalendarDays size={28} aria-hidden="true" className="mx-auto text-ink-muted" />
            <p className="mt-3 font-semibold text-ink">
              {rows.length ? REPORT_SCREEN.emptyNoMatch : REPORT_SCREEN.emptyNoStudents}
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              {rows.length ? REPORT_SCREEN.emptyNoMatchHint : REPORT_SCREEN.emptyNoStudentsHint}
            </p>
          </div>
        )}
      </section>

      {/* نسخة الورق: مصدرها REPORT_DOCUMENT بالفصحى، ومش بتقرأ من نصوص الشاشة. */}
      <section className="hidden print:block">
        <header className="mb-4 border-b border-line pb-2">
          <h1 className="text-xl font-bold text-ink">{REPORT_DOCUMENT.heading(monthLabel)}</h1>
          <p className="mt-1 text-sm leading-7 text-ink-soft">{REPORT_DOCUMENT.intro}</p>
        </header>
        <table className="table-clean w-full">
          <thead>
            <tr>
              <th>{REPORT_DOCUMENT.table.student}</th>
              <th>{REPORT_DOCUMENT.table.code}</th>
              <th>{REPORT_DOCUMENT.table.present}</th>
              <th>{REPORT_DOCUMENT.table.absent}</th>
              <th>{REPORT_DOCUMENT.table.late}</th>
              <th>{REPORT_DOCUMENT.table.makeup}</th>
              <th>{REPORT_DOCUMENT.table.rate}</th>
              <th>{REPORT_DOCUMENT.table.paper}</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row) => {
              const rate = attendanceRate(row);
              return (
                <tr key={`doc-${row.studentId}`}>
                  <td className="font-semibold text-ink">
                    {row.name}
                    {!row.isActive ? ` — ${REPORT_DOCUMENT.inactive}` : ""}
                  </td>
                  <td dir="ltr" className="text-right">{row.studentCode}</td>
                  <td>{formatNumber(row.attendance.present)}</td>
                  <td>{formatNumber(row.attendance.absent)}</td>
                  <td>{formatNumber(row.attendance.late)}</td>
                  <td>{formatNumber(row.attendance.makeup_session)}</td>
                  <td>{rate === null ? REPORT_DOCUMENT.noRecords : formatPercentValue(rate)}</td>
                  <td>
                    {row.paper
                      ? `${row.paper.title} — ${formatShortDate(row.paper.submittedAt)}`
                      : REPORT_DOCUMENT.noPaper}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-4 border-t border-line pt-2 text-xs text-ink-muted">{REPORT_DOCUMENT.footer}</p>
      </section>
    </>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof UserRound;
  label: string;
  value: string;
  tone: "sky" | "green" | "rose" | "violet";
}) {
  const tones = {
    sky: "bg-sky-100 text-sky-700",
    green: "bg-success-100 text-success-700",
    rose: "bg-danger-50 text-danger-700",
    violet: "bg-violet-100 text-violet-700",
  };

  return (
    <article className="card flex items-center gap-4 p-4 sm:p-5">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
        <Icon size={20} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-ink-muted">{label}</p>
        <p className="mt-0.5 text-2xl font-bold leading-tight text-ink">{value}</p>
      </div>
    </article>
  );
}
