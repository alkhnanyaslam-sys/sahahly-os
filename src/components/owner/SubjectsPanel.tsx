"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LANGUAGE_LABELS, LANGUAGES } from "@/lib/owner-question-shared";
import { formatNumber } from "@/lib/utils";
import { Tone } from "@/components/owner/ui";

export interface SubjectPanelRow {
  id: string;
  name: string;
  language: string;
  is_active: boolean;
  sort_order: number | null;
  legacy: boolean | null;
  questionCount: number | null;
  gradeLabels: string[];
}

function SubjectRow({ subject }: { subject: SubjectPanelRow }) {
  const router = useRouter();
  const [name, setName] = useState(subject.name);
  const [language, setLanguage] = useState(subject.language || "ar");
  const [isActive, setIsActive] = useState(subject.is_active);
  const [sortOrder, setSortOrder] = useState(String(subject.sort_order ?? 0));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const dirty =
    name !== subject.name ||
    language !== subject.language ||
    isActive !== subject.is_active ||
    Number(sortOrder) !== (subject.sort_order ?? 0);

  async function save() {
    if (
      name.trim() !== subject.name &&
      !window.confirm(
        `إعادة تسمية «${subject.name}» إلى «${name.trim()}»؟ أسئلة البنك مرتبطة بالاسم نصيًا ولن تنتقل تلقائيًا — ستظل تحت الاسم القديم حتى تُنقل بعملية منفصلة.`
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/subjects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: subject.id,
          name: name.trim(),
          language,
          isActive,
          sortOrder: Number(sortOrder),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "تعذّر الحفظ.");
      setMessage({ kind: "success", text: "حُفظ." });
      router.refresh();
    } catch (error) {
      setMessage({
        kind: "error",
        text: error instanceof Error ? error.message : "تعذّر الحفظ.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <tr>
      <td className="min-w-48">
        <input
          className="input"
          aria-label="اسم المادة"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Link
            href={`/owner/questions?subject=${encodeURIComponent(subject.name)}`}
            className="text-xs font-bold text-brand-deep dark:text-blue-300"
          >
            أسئلة المادة
          </Link>
          {subject.legacy ? <Tone tone="quiet">قديمة (legacy)</Tone> : null}
        </div>
      </td>
      <td>
        <select
          className="input min-w-32"
          aria-label="لغة المادة"
          value={language}
          onChange={(event) => setLanguage(event.target.value)}
        >
          {LANGUAGES.map((code) => (
            <option key={code} value={code}>
              {LANGUAGE_LABELS[code]}
            </option>
          ))}
        </select>
      </td>
      <td className="tabular-nums">
        {subject.questionCount === null ? "—" : formatNumber(subject.questionCount)}
      </td>
      <td className="max-w-56 text-xs leading-5">
        {subject.gradeLabels.length > 0 ? subject.gradeLabels.join(" · ") : "بلا ربط صفوف"}
      </td>
      <td>
        <label className="flex items-center gap-2 font-semibold text-ink">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          {isActive ? "مفعّلة" : "موقوفة"}
        </label>
      </td>
      <td>
        <input
          className="input w-24"
          type="number"
          min={0}
          aria-label="ترتيب المادة"
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value)}
        />
      </td>
      <td>
        <button type="button" className="nz-x-btn sm" disabled={busy || !dirty} onClick={save}>
          {busy ? <DemoIcon name="refresh" size={16} className="animate-spin" /> : <DemoIcon name="check" size={16} />}
          حفظ
        </button>
        {message ? (
          <p
            role="alert"
            className={`mt-2 text-xs font-bold ${
              message.kind === "success" ? "text-success-700" : "text-danger-700"
            }`}
          >
            {message.text}
          </p>
        ) : null}
      </td>
    </tr>
  );
}

export function SubjectsPanel({ subjects }: { subjects: SubjectPanelRow[] }) {
  return (
    <div className="card overflow-x-auto">
      <table className="table-clean min-w-[980px]">
        <thead>
          <tr>
            <th>المادة</th>
            <th>اللغة</th>
            <th>أسئلة (كاش)</th>
            <th>الصفوف/الشعب المرتبطة</th>
            <th>التفعيل</th>
            <th>الترتيب</th>
            <th>إجراء</th>
          </tr>
        </thead>
        <tbody>
          {subjects.map((subject) => (
            <SubjectRow key={subject.id} subject={subject} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
