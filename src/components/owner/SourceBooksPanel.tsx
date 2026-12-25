"use client";

import { useState } from "react";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LICENSE_LABELS, LICENSE_STATUSES } from "@/lib/owner-question-shared";
import { formatNumber } from "@/lib/utils";
import { Tone } from "@/components/owner/ui";

export interface SourceBookPanelRow {
  name: string;
  kind: string | null;
  serving: boolean | null;
  license_status: string | null;
  license_note: string | null;
  questionCount: number | null;
  documentedAllowed: boolean;
}

function SourceBookRow({ book }: { book: SourceBookPanelRow }) {
  const router = useRouter();
  const [serving, setServing] = useState(book.serving === true);
  const [licenseStatus, setLicenseStatus] = useState(
    (LICENSE_STATUSES as readonly string[]).includes(book.license_status ?? "")
      ? (book.license_status as string)
      : "unknown"
  );
  const [licenseNote, setLicenseNote] = useState(book.license_note ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const dirty =
    serving !== (book.serving === true) ||
    licenseStatus !== ((book.license_status as string) || "unknown") ||
    licenseNote !== (book.license_note ?? "");

  async function save() {
    if (
      licenseStatus !== "unknown" &&
      licenseStatus !== book.license_status &&
      !window.confirm(
        `توثيق ترخيص «${book.name}» كـ«${LICENSE_LABELS[licenseStatus]}» إقرار بأن عندك مستندًا يثبت حق النشر على المنصة. متأكد؟`
      )
    )
      return;
    if (
      serving &&
      book.serving !== true &&
      !window.confirm(
        `تشغيل خدمة «${book.name}»؟ ده وحده لا يفتح مصدرًا تجاريًا غير موثّق للطالب العادي — الترخيص الموثّق وبوابة الكتب فوقه.`
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/source-books", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: book.name, serving, licenseStatus, licenseNote }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "تعذّر الحفظ.");
      setMessage({ kind: "success", text: "حُفظ وسُجّل في التدقيق." });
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
      <td className="max-w-56">
        <Link
          href={`/owner/questions?source_book=${encodeURIComponent(book.name)}`}
          className="font-bold text-ink hover:text-brand-deep dark:hover:text-blue-300"
        >
          {book.name}
        </Link>
        <p className="mt-1 text-xs text-ink-muted">النوع: {book.kind ?? "—"}</p>
        {book.documentedAllowed ? (
          <Tone tone="success">موثّق مسموح للطالب</Tone>
        ) : (
          <Tone tone="warning">غير مفتوح للطالب العادي</Tone>
        )}
      </td>
      <td className="tabular-nums">
        {book.questionCount === null ? "غير متاح" : formatNumber(book.questionCount)}
      </td>
      <td>
        <select
          className="input min-w-36"
          aria-label={`حالة ترخيص ${book.name}`}
          value={licenseStatus}
          onChange={(event) => setLicenseStatus(event.target.value)}
        >
          {LICENSE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {LICENSE_LABELS[status]}
            </option>
          ))}
        </select>
        {book.license_status &&
        !(LICENSE_STATUSES as readonly string[]).includes(book.license_status) ? (
          <p className="mt-1 text-xs text-warning-700">
            القيمة الحالية: {LICENSE_LABELS[book.license_status] ?? book.license_status}
          </p>
        ) : null}
      </td>
      <td>
        <label className="flex items-center gap-2 font-semibold text-ink">
          <input
            type="checkbox"
            checked={serving}
            onChange={(event) => setServing(event.target.checked)}
          />
          {serving ? "الخدمة شغالة" : "الخدمة مقفولة"}
        </label>
      </td>
      <td className="min-w-56">
        <textarea
          className="input min-h-16"
          aria-label={`ملاحظة ترخيص ${book.name}`}
          value={licenseNote}
          onChange={(event) => setLicenseNote(event.target.value)}
          placeholder="مستند/أساس الترخيص…"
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

export function SourceBooksPanel({ books }: { books: SourceBookPanelRow[] }) {
  return (
    <div className="space-y-3">
      <p className="alert-warning">
        تنبيه: تشغيل <span dir="ltr">serving</span> وحده لا يفتح كتابًا تجاريًا للطالب العادي.
        الخدمة للطالب تشترط ترخيصًا موثّقًا في السجل (وزاري/داخلي/مرخّص)، وبوابة الكتب
        (BOOKS_GATE) فوق الكل ولا تُغيَّر من هنا. إقفال serving يقفل المصدر على الجميع فورًا.
      </p>
      <div className="card overflow-x-auto">
        <table className="table-clean min-w-[980px]">
          <thead>
            <tr>
              <th>المصدر</th>
              <th>أسئلة البنك</th>
              <th>الترخيص</th>
              <th>الخدمة</th>
              <th>ملاحظة الترخيص</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            {books.map((book) => (
              <SourceBookRow key={book.name} book={book} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
