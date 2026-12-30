"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { countPhrase, STUDENTS } from "@/lib/arabic-count";
import { REPORT_DOCUMENT, REPORT_SCREEN } from "@/lib/report-copy";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { AttendanceStatus } from "@/types/database";
import { formatNumber, formatPercentValue, formatShortDate, formatMonthLabel } from "@/lib/utils";
import FilterBar from "@/components/dashboard/FilterBar";
import KpiCard from "@/components/dashboard/KpiCard";
import { AvatarInitials, EmptyState, ProgressBar, SectionCard } from "@/components/dashboard/TeacherUI";

type AttendanceCounts = Record<AttendanceStatus, number>;

export interface StudentReportRow {
  studentId: string;
  name: string;
  studentCode: string;
  isActive: boolean;
  parentPhone: string | null;
  attendance: AttendanceCounts;
  totalSessions: number;
  paper: {
    title: string;
    submittedAt: string;
    href: string | null;
  } | null;
  electronic?: {
    approvedCount: number;
    pendingCount: number;
    averagePercent: number | null;
    latestTitle: string | null;
    latestScore: number | null;
    latestMax: number | null;
  };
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
        <KpiCard icon="user" tone="blue" label={REPORT_SCREEN.cards.students} value={formatNumber(totals.students)} />
        <KpiCard icon="checkCircle" tone="teal" label={REPORT_SCREEN.cards.present} value={formatNumber(totals.present)} />
        <KpiCard icon="userX" tone="danger" label={REPORT_SCREEN.cards.absent} value={formatNumber(totals.absent)} />
        <KpiCard icon="doc" tone="violet" label={REPORT_SCREEN.cards.papers} value={formatNumber(totals.papers)} />
      </section>

      <div className="print:hidden">
      <SectionCard
        title={REPORT_SCREEN.heading(monthLabel)}
        subtitle={`${REPORT_SCREEN.intro} اليوم اللي مفيش فيه سجل مش بيتحسب غياب.`}
        icon="doc"
        tone="teal"
        action={
          <div className="flex items-center gap-3">
            <p className="text-xs tabular-nums text-[light-dark(#5d6d8c,#a9b8d2)]">
              {formatNumber(filteredRows.length)} من {countPhrase(rows.length, STUDENTS)} · {currentMonthLabel}
            </p>
            <button type="button" onClick={() => window.print()} className="nz-ghost-btn no-print shrink-0">
              <DemoIcon name="printer" size={16} aria-hidden="true" />
              طباعة التقرير
            </button>
          </div>
        }
      >

        <FilterBar columns={4} className="no-print">
          <div className="md:col-span-2">
            <label htmlFor="report-search" className="text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
              بحث
              <span className="search mt-1 block">
                <DemoIcon name="search" aria-hidden="true" className="search-icon" />
                <input
                  id="report-search"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="ابحث باسم الطالب أو الكود"
                />
              </span>
            </label>
          </div>
          <form action="/dashboard/reports" method="get" className="flex items-end gap-2 md:col-span-2">
            <label htmlFor="report-month" className="flex-1 text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
              الشهر
              <select
                id="report-month"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full"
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
            <button type="submit" className="nz-ghost-btn shrink-0">اعرض الشهر</button>
          </form>
        </FilterBar>

        {filteredRows.length ? (
          <div className="nz-tbl-wrap" style={{ border: 0, borderRadius: 0, boxShadow: "none" }}>
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead>
                <tr>
                  <th scope="col">الطالب</th>
                  <th scope="col">حضر</th>
                  <th scope="col">غاب</th>
                  <th scope="col">تأخر</th>
                  <th scope="col">تعويضية</th>
                  <th scope="col">نسبة الحضور</th>
                  <th scope="col">نتائج إلكترونية معتمدة</th>
                  <th scope="col">أحدث ورقة إجابة</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const rate = attendanceRate(row);
                  return (
                    <tr key={row.studentId}>
                      <td>
                        <span className="flex items-center gap-2.5">
                          <AvatarInitials name={row.name} tone="teal" />
                          <span>
                            <span className="block font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{row.name}</span>
                            <span dir="ltr" className="block text-right text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                              {row.studentCode}
                              {!row.isActive ? ` · ${REPORT_SCREEN.inactive}` : ""}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="font-extrabold text-[light-dark(#14663a,#7fe3ae)]">{formatNumber(row.attendance.present)}</td>
                      <td className="font-extrabold text-[light-dark(#b02a45,#ff9db2)]">{formatNumber(row.attendance.absent)}</td>
                      <td>{formatNumber(row.attendance.late)}</td>
                      <td>{formatNumber(row.attendance.makeup_session)}</td>
                      <td>
                        {rate === null ? (
                          <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{REPORT_SCREEN.noRecords}</span>
                        ) : (
                          <span className="flex min-w-28 items-center gap-2">
                            <ProgressBar value={rate} tone={rate >= 75 ? "teal" : rate >= 50 ? "amber" : "danger"} label={`نسبة حضور ${row.name}`} className="h-1.5 w-16" />
                            <span className="text-xs font-extrabold tabular-nums text-[light-dark(#334155,#c3d2ea)]">
                              {formatPercentValue(rate)}
                            </span>
                          </span>
                        )}
                      </td>
                      <td>
                        {row.electronic && (row.electronic.approvedCount || row.electronic.pendingCount) ? (
                          <div className="flex min-w-44 flex-col gap-1">
                            <b>{row.electronic.averagePercent === null ? "لسه مفيش معتمد" : `متوسط ${formatPercentValue(row.electronic.averagePercent)}`}</b>
                            <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                              {formatNumber(row.electronic.approvedCount)} معتمدة في التقرير
                              {row.electronic.pendingCount ? ` · ${formatNumber(row.electronic.pendingCount)} مستنية اعتماد` : ""}
                            </span>
                            {row.electronic.latestTitle ? <span className="text-xs">آخرها: {row.electronic.latestTitle} — {row.electronic.latestScore}/{row.electronic.latestMax}</span> : null}
                          </div>
                        ) : <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">لسه مفيش نتيجة إلكترونية</span>}
                      </td>
                      <td>
                        {row.paper ? (
                          <div className="flex min-w-48 flex-col gap-1">
                            {row.paper.href ? (
                              <Link
                                href={row.paper.href}
                                target="_blank"
                                rel="noreferrer"
                                className="nz-mini-btn min-h-11"
                              >
                                <DemoIcon name="doc" size={15} aria-hidden="true" />
                                <span className="max-w-48 truncate">{row.paper.title}</span>
                              </Link>
                            ) : (
                              <span className="text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">{row.paper.title}</span>
                            )}
                            <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{formatShortDate(row.paper.submittedAt)}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{REPORT_SCREEN.noPaper}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon="calendar"
            tone="teal"
            title={rows.length ? REPORT_SCREEN.emptyNoMatch : REPORT_SCREEN.emptyNoStudents}
            body={rows.length ? REPORT_SCREEN.emptyNoMatchHint : REPORT_SCREEN.emptyNoStudentsHint}
          />
        )}
      </SectionCard>
      </div>

      {/* نسخة الورق: مصدرها REPORT_DOCUMENT بالفصحى، ومش بتقرأ من نصوص الشاشة. */}
      <section className="hidden print:block">
        <header className="mb-4 border-b border-[light-dark(#e2e8f4,#263453)] pb-2">
          <h1 className="text-xl font-bold text-[light-dark(#0a1e46,#f2f6ff)]">{REPORT_DOCUMENT.heading(monthLabel)}</h1>
          <p className="mt-1 text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">{REPORT_DOCUMENT.intro}</p>
        </header>
        <table className="w-full border-collapse text-sm w-full tabular-nums">
          <thead>
            <tr>
              <th scope="col">{REPORT_DOCUMENT.table.student}</th>
              <th scope="col">{REPORT_DOCUMENT.table.code}</th>
              <th scope="col">{REPORT_DOCUMENT.table.present}</th>
              <th scope="col">{REPORT_DOCUMENT.table.absent}</th>
              <th scope="col">{REPORT_DOCUMENT.table.late}</th>
              <th scope="col">{REPORT_DOCUMENT.table.makeup}</th>
              <th scope="col">{REPORT_DOCUMENT.table.rate}</th>
              <th scope="col">{REPORT_DOCUMENT.table.paper}</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row) => {
              const rate = attendanceRate(row);
              return (
                <tr key={`doc-${row.studentId}`}>
                  <td className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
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
        <p className="mt-4 border-t border-[light-dark(#e2e8f4,#263453)] pt-2 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{REPORT_DOCUMENT.footer}</p>
      </section>
    </>
  );
}

