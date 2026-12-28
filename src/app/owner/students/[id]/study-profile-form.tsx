"use client";

import { useMemo, useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import { useRouter } from "next/navigation";
import { SECOND_LANGUAGES, type SecondLanguageCode } from "@/lib/second-language-core";

/**
 * تعديل الملف الدراسي للطالب (نظام/مرحلة/صف/شعبة/سنة/ترم) من لوحة
 * المالك فقط. التأكيد يعرض قبل/بعد صراحة، والفرض الحقيقي خادمي في
 * PATCH /api/owner/students/[id] (requireApiSuperAdmin + audit).
 */

export type StudyOption = { id: string; name: string; parentId?: string | null };

export type StudyProfileValue = {
  systemId: string | null;
  stageId: string | null;
  gradeId: string | null;
  trackId: string | null;
  academicYearId: string | null;
  currentTerm: "term1" | "term2" | "full_year" | null;
  secondLanguage: SecondLanguageCode | null;
};

const TERM_LABELS = {
  term1: "الفصل الدراسي الأول",
  term2: "الفصل الدراسي الثاني",
  full_year: "العام كاملًا",
} as const;

export function StudyProfileForm({
  userId,
  current,
  systems,
  stages,
  grades,
  tracks,
  academicYears,
  yearTermAvailable,
}: {
  userId: string;
  current: StudyProfileValue;
  systems: StudyOption[];
  stages: StudyOption[];
  grades: StudyOption[];
  tracks: StudyOption[];
  academicYears: StudyOption[];
  /** أعمدة السنة/الترم (055/057) موجودة في قاعدة البيانات الحالية؟ */
  yearTermAvailable: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState<StudyProfileValue>(current);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const visibleStages = useMemo(
    () => (value.systemId ? stages.filter((row) => row.parentId === value.systemId) : stages),
    [stages, value.systemId]
  );
  const visibleGrades = useMemo(
    () => (value.stageId ? grades.filter((row) => row.parentId === value.stageId) : grades),
    [grades, value.stageId]
  );
  const visibleTracks = useMemo(
    () => (value.gradeId ? tracks.filter((row) => row.parentId === value.gradeId) : []),
    [tracks, value.gradeId]
  );

  const labelOf = (options: StudyOption[], id: string | null) =>
    id ? (options.find((row) => row.id === id)?.name ?? "—") : "غير محدد";
  const describe = (v: StudyProfileValue) => [
    ["النظام", labelOf(systems, v.systemId)],
    ["المرحلة", labelOf(stages, v.stageId)],
    ["الصف", labelOf(grades, v.gradeId)],
    ["الشعبة", labelOf(tracks, v.trackId)],
    ["السنة الدراسية", labelOf(academicYears, v.academicYearId)],
    ["الترم", v.currentTerm ? TERM_LABELS[v.currentTerm] : "غير محدد"],
    ["اللغة الثانية", SECOND_LANGUAGES.find((l) => l.code === v.secondLanguage)?.label ?? "غير محددة"],
  ] as const;

  const changed =
    value.systemId !== current.systemId ||
    value.stageId !== current.stageId ||
    value.gradeId !== current.gradeId ||
    value.trackId !== current.trackId ||
    value.academicYearId !== current.academicYearId ||
    value.currentTerm !== current.currentTerm ||
    value.secondLanguage !== current.secondLanguage;

  async function submit() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`/api/owner/students/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "study_profile", ...value }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        warning?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "مقدرناش نحفظ الملف الدراسي.");
      setSuccess(
        data.warning ??
          "اتحفظ الملف الدراسي الجديد واتسجل التغيير (قبل/بعد) في سجل النشاط."
      );
      setConfirming(false);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "حصلت مشكلة. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  const selectClass = "nz-x-input w-full";
  return (
    <section aria-label="الملف الدراسي" className="space-y-3">
      <h3 className="flex items-center gap-2 text-base font-extrabold nz-x-ink">
        <DemoIcon name="grad" size={18} />
        الملف الدراسي (تعديل المالك فقط)
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="nz-x-label">النظام</span>
          <select
            className={selectClass}
            value={value.systemId ?? ""}
            onChange={(event) =>
              setValue((v) => ({
                ...v,
                systemId: event.target.value || null,
                stageId: null,
                gradeId: null,
                trackId: null,
              }))
            }
          >
            <option value="">غير محدد</option>
            {systems.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="nz-x-label">المرحلة</span>
          <select
            className={selectClass}
            value={value.stageId ?? ""}
            onChange={(event) =>
              setValue((v) => ({ ...v, stageId: event.target.value || null, gradeId: null, trackId: null }))
            }
          >
            <option value="">غير محددة</option>
            {visibleStages.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="nz-x-label">الصف</span>
          <select
            className={selectClass}
            value={value.gradeId ?? ""}
            onChange={(event) =>
              setValue((v) => ({ ...v, gradeId: event.target.value || null, trackId: null }))
            }
          >
            <option value="">غير محدد</option>
            {visibleGrades.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="nz-x-label">الشعبة</span>
          <select
            className={selectClass}
            value={value.trackId ?? ""}
            disabled={!value.gradeId || visibleTracks.length === 0}
            onChange={(event) => setValue((v) => ({ ...v, trackId: event.target.value || null }))}
          >
            <option value="">
              {!value.gradeId
                ? "اختار الصف الأول"
                : visibleTracks.length === 0
                  ? "لا شعب لهذا الصف"
                  : "غير محددة"}
            </option>
            {visibleTracks.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="nz-x-label">السنة الدراسية</span>
          <select
            className={selectClass}
            value={value.academicYearId ?? ""}
            disabled={!yearTermAvailable}
            onChange={(event) =>
              setValue((v) => ({ ...v, academicYearId: event.target.value || null }))
            }
          >
            <option value="">غير محددة</option>
            {academicYears.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="nz-x-label">الترم</span>
          <select
            className={selectClass}
            value={value.currentTerm ?? ""}
            disabled={!yearTermAvailable}
            onChange={(event) =>
              setValue((v) => ({
                ...v,
                currentTerm: (event.target.value || null) as StudyProfileValue["currentTerm"],
              }))
            }
          >
            <option value="">غير محدد</option>
            {Object.entries(TERM_LABELS).map(([term, label]) => (
              <option key={term} value={term}>{label}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="nz-x-label">اللغة الثانية</span>
          <select
            className={selectClass}
            value={value.secondLanguage ?? ""}
            onChange={(event) =>
              setValue((v) => ({
                ...v,
                secondLanguage: (event.target.value || null) as SecondLanguageCode | null,
              }))
            }
          >
            <option value="">غير محددة</option>
            {SECOND_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>{lang.label}</option>
            ))}
          </select>
        </label>
      </div>

      {!yearTermAvailable ? (
        <p className="nz-x-alert warning text-sm">
          السنة/الترم معطّلين حاليًا: أعمدتهما محتاجة migration 055 ثم 057 مطبّقة في قاعدة
          البيانات. النظام/المرحلة/الصف/الشعبة قابلين للتعديل دلوقتي.
        </p>
      ) : null}
      {error ? <p role="alert" className="nz-x-alert error">{error}</p> : null}
      {success ? <p role="status" className="nz-x-alert success">{success}</p> : null}

      {confirming ? (
        <div className="nz-x-alert warning space-y-3">
          <p className="font-bold">تأكيد تغيير الملف الدراسي — راجع قبل/بعد:</p>
          <div className="overflow-x-auto">
            <table className="nz-x-table w-full text-sm">
              <thead>
                <tr><th>البند</th><th>قبل</th><th>بعد</th></tr>
              </thead>
              <tbody>
                {describe(current).map(([label, before], index) => {
                  const after = describe(value)[index][1];
                  return (
                    <tr key={label} className={before !== after ? "font-extrabold" : undefined}>
                      <td>{label}</td>
                      <td>{before}</td>
                      <td>{after}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-sm">
            التغيير هيتسجل في سجل النشاط بقيم قبل/بعد، وربط المنهج الحالي هيتصفّر عشان ما يفضلش
            منهج قديم على صف/نظام جديد.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="nz-x-btn sm" disabled={busy} onClick={submit}>
              <DemoIcon name="check" size={16} />
              {busy ? "بيحفظ…" : "تأكيد الحفظ"}
            </button>
            <button
              type="button"
              className="nz-x-ghost"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              رجوع للتعديل
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="nz-x-btn sm"
          disabled={!changed || busy}
          onClick={() => setConfirming(true)}
        >
          <DemoIcon name="check" size={16} />
          {changed ? "مراجعة وتأكيد التغيير" : "لا تغييرات بعد"}
        </button>
      )}
    </section>
  );
}
