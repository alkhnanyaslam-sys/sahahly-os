"use client";

import { useMemo, useState } from "react";
import DemoIcon from "@/components/dashboard/DemoIcon";
import {
  GRADE_LABELS,
  SYSTEM_LABELS,
  TRACK_OPTIONS,
  type TeacherBankScope,
} from "@/lib/teacher-bank-core";

export interface PublicPartial {
  id: string;
  label: string;
  count: number;
  aliases: string[];
}

const FIELD_CLASS =
  "w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60";
const LABEL_CLASS =
  "mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]";

/**
 * مادة المدرس المقفولة: بتتعرض بس، ومفيش اختيار مادة تانية في أي
 * سطح من أسطح البنك (قاعدة إسلام: «مدرس اختار مادة مفيش غير
 * المادة دي بس جوه»).
 */
export function LockedSubjectField({ subject }: { subject: string }) {
  return (
    <div className="block text-sm">
      <span className={LABEL_CLASS}>المادة</span>
      <p
        className={`${FIELD_CLASS} flex min-h-11 items-center gap-2 font-bold`}
        aria-label={`مادتك المقفولة: ${subject}`}
      >
        <DemoIcon name="lock" size={15} aria-hidden="true" />
        {subject}
        <span className="text-xs font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]">
          مادتك بس — مقفولة
        </span>
      </p>
    </div>
  );
}

/** صف/نظام/شعبة: نطاق واحد بلا خلط في كل أسطح بنك المدرس. */
export function BankScopeFields({
  scope,
  onChange,
}: {
  scope: TeacherBankScope;
  onChange: (scope: TeacherBankScope) => void;
}) {
  return (
    <>
      <label className="block text-sm">
        <span className={LABEL_CLASS}>الصف</span>
        <select
          className={FIELD_CLASS}
          value={scope.grade}
          onChange={(event) => onChange({ ...scope, grade: Number(event.target.value) })}
        >
          {[1, 2, 3].map((grade) => (
            <option key={grade} value={grade}>
              {GRADE_LABELS[grade]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className={LABEL_CLASS}>النظام</span>
        <select
          className={FIELD_CLASS}
          value={scope.system}
          onChange={(event) => onChange({ ...scope, system: event.target.value })}
        >
          {Object.entries(SYSTEM_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className={LABEL_CLASS}>الشعبة</span>
        <select
          className={FIELD_CLASS}
          value={scope.track ?? ""}
          onChange={(event) => onChange({ ...scope, track: event.target.value || null })}
        >
          {TRACK_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

/**
 * قائمة جزئيات منهجية نظيفة — اختيار متعدد دروس/أبواب ودمجها في
 * ورقة واحدة. الأسماء منهجية بس: بلا مصادر ولا نماذج ولا مفاتيح.
 * مفيش اختيار = كل جزئيات المنهج في النطاق.
 */
export function PartialMultiSelect({
  partials,
  selectedIds,
  onChange,
  loading = false,
}: {
  partials: PublicPartial[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
}) {
  const [filter, setFilter] = useState("");
  const visible = useMemo(() => {
    const needle = filter.trim();
    if (!needle) return partials;
    return partials.filter(
      (partial) =>
        partial.label.includes(needle) ||
        partial.aliases.some((alias) => alias.includes(needle))
    );
  }, [partials, filter]);
  const selected = partials.filter((partial) => selectedIds.includes(partial.id));

  function toggle(id: string) {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((item) => item !== id)
        : [...selectedIds, id]
    );
  }

  return (
    <fieldset className="space-y-2">
      <legend className={LABEL_CLASS}>
        جزئيات المنهج (اختيار متعدد — المختار بيندمج في ورقة واحدة)
      </legend>
      {selected.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {selected.map((partial) => (
            <button
              key={partial.id}
              type="button"
              onClick={() => toggle(partial.id)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#1457e6] bg-[light-dark(#eef4ff,#16294d)] px-3 py-1 text-xs font-bold text-[light-dark(#0d43b8,#9dc2ff)]"
              aria-label={`شيل جزئية ${partial.label}`}
            >
              {partial.label}
              <DemoIcon name="x" size={12} aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChange([])}
            className="nz-ghost-btn px-3 py-1 text-xs"
          >
            كل المنهج
          </button>
        </div>
      ) : (
        <p className="text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
          مفيش جزئية مختارة = كل جزئيات المنهج في الصف والنظام والشعبة دول.
        </p>
      )}
      <input
        className={FIELD_CLASS}
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder="دوّر في جزئيات مادتك بالاسم"
        aria-label="بحث في جزئيات المنهج"
      />
      <div className="max-h-56 space-y-1 overflow-y-auto rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] p-2">
        {loading ? (
          <p className="px-2 py-3 text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">
            بنجيب جزئيات مادتك…
          </p>
        ) : visible.length === 0 ? (
          <p className="px-2 py-3 text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">
            مفيش جزئيات منهجية ظاهرة في النطاق ده لسه.
          </p>
        ) : (
          visible.map((partial) => {
            const checked = selectedIds.includes(partial.id);
            return (
              <label
                key={partial.id}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-sm transition-colors hover:bg-[light-dark(#f5f8fd,#16243f)]"
              >
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-[#1457e6]"
                  checked={checked}
                  onChange={() => toggle(partial.id)}
                />
                <span className="min-w-0 flex-1 font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
                  {partial.label}
                  {partial.aliases.length > 0 && (
                    <span className="block truncate text-xs font-normal text-[light-dark(#5d6d8c,#a9b8d2)]">
                      {partial.aliases.slice(0, 3).join("، ")}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                  {partial.count} سؤال
                </span>
              </label>
            );
          })
        )}
      </div>
    </fieldset>
  );
}
