"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { Tone } from "@/components/owner/ui";
import { PERSON_TYPE_LABELS, type PersonRow } from "@/lib/owner-people-shared";
import { formatDateAr } from "@/lib/utils";

/** جدول الأشخاص الموحد مع تحديد متعدد وتصدير CSV (المحدد أو المفلتر كله). */
export default function UsersTable({
  rows,
  exportQuery,
}: {
  rows: PersonRow[];
  exportQuery: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.key));
  const exportHref =
    selected.size > 0
      ? `/api/owner/users/export?ids=${encodeURIComponent([...selected].join(","))}`
      : `/api/owner/users/export?${exportQuery}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <a href={exportHref} className="nz-x-ghost">
          <DemoIcon name="download" className="h-4 w-4" />
          {selected.size > 0 ? `تصدير المحدد (${selected.size}) CSV` : "تصدير المفلتر CSV"}
        </a>
        {selected.size > 0 ? (
          <button type="button" className="nz-x-ghost" onClick={() => setSelected(new Set())}>
            إلغاء التحديد
          </button>
        ) : null}
      </div>
      <div className="nz-x-card nz-x-table-wrap">
        <table className="nz-x-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="تحديد الكل في الصفحة"
                  checked={allChecked}
                  onChange={(e) =>
                    setSelected(e.target.checked ? new Set(rows.map((r) => r.key)) : new Set())
                  }
                />
              </th>
              <th>الاسم</th>
              <th>النوع</th>
              <th>الهاتف</th>
              <th>تفاصيل</th>
              <th>الحالة</th>
              <th>تاريخ التسجيل</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`تحديد ${row.name}`}
                    checked={selected.has(row.key)}
                    onChange={() => toggle(row.key)}
                  />
                </td>
                <td className="font-bold nz-x-ink">{row.name}</td>
                <td><Tone tone="brand">{PERSON_TYPE_LABELS[row.type]}</Tone></td>
                <td dir="ltr" className="text-left tabular-nums">{row.phone ?? "—"}</td>
                <td className="nz-x-muted">{row.detail ?? "—"}</td>
                <td><Tone tone={row.statusTone}>{row.statusLabel}</Tone></td>
                <td className="tabular-nums">{formatDateAr(row.createdAt)}</td>
                <td>
                  <Link href={row.href} className="nz-x-ghost">التفاصيل</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
