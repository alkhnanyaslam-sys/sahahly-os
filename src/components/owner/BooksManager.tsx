"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, Loader2, Trash2, UploadCloud, XCircle } from "lucide-react";

export interface BookOption {
  id: string;
  name: string;
}

export interface GradeOption extends BookOption {
  stage_id: string;
}

export interface OwnerBook {
  id: string;
  title: string;
  publisher: string;
  book_type: string;
  stage_label: string;
  grade_label: string;
  subject_label: string;
  file_name: string;
  byte_size: number | null;
  page_count: number | null;
  chunk_count: number;
  status: "uploaded" | "indexed" | "failed";
  index_note: string | null;
  created_at: string;
}

const STATUS_LABEL: Record<OwnerBook["status"], string> = {
  uploaded: "اترفع، مستني الفهرسة",
  indexed: "مفهرس",
  failed: "الفهرسة فشلت",
};

function formatSize(bytes: number | null): string {
  if (!bytes) return "—";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} ميجا` : `${Math.max(1, Math.round(bytes / 1024))} كيلو`;
}

export default function BooksManager({
  stages,
  grades,
  subjects,
  initialBooks,
}: {
  stages: BookOption[];
  grades: GradeOption[];
  subjects: BookOption[];
  initialBooks: OwnerBook[];
}) {
  const [books, setBooks] = useState<OwnerBook[]>(initialBooks);
  const [stageId, setStageId] = useState(stages[0]?.id ?? "");
  const [gradeId, setGradeId] = useState("");
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [publisher, setPublisher] = useState("");
  const [bookType, setBookType] = useState<"شرح" | "أسئلة">("شرح");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const gradeOptions = useMemo(
    () => grades.filter((grade) => !stageId || grade.stage_id === stageId),
    [grades, stageId]
  );

  useEffect(() => {
    if (!gradeOptions.some((grade) => grade.id === gradeId)) {
      setGradeId(gradeOptions[0]?.id ?? "");
    }
  }, [gradeOptions, gradeId]);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/owner/books", { cache: "no-store" });
    if (!response.ok) return;
    const payload = await response.json();
    setBooks(payload.books ?? []);
  }, []);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setDone("");

    if (!file) return setError("اختار ملف PDF الأول.");
    if (!stageId || !gradeId || !subjectId) return setError("اختار المرحلة والصف والمادة.");
    if (title.trim().length < 2) return setError("اكتب اسم الكتاب.");
    if (publisher.trim().length < 2) return setError("اكتب اسم الناشر.");

    setBusy(true);
    try {
      setStep("بنرفع الملف…");
      const form = new FormData();
      form.set("file", file);
      form.set("title", title.trim());
      form.set("publisher", publisher.trim());
      form.set("bookType", bookType);
      form.set("stageId", stageId);
      form.set("gradeId", gradeId);
      form.set("subjectId", subjectId);

      const uploadResponse = await fetch("/api/owner/books", { method: "POST", body: form });
      const uploadPayload = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok) throw new Error(uploadPayload.error ?? "الرفع فشل.");

      const bookId = uploadPayload.book?.id as string | undefined;
      if (!bookId) throw new Error("الرفع رجع من غير معرّف كتاب.");

      setStep("بنقرا الكتاب ونفهرسه…");
      const indexResponse = await fetch(`/api/owner/books/${bookId}/index`, { method: "POST" });
      const indexPayload = await indexResponse.json().catch(() => ({}));
      if (!indexResponse.ok) throw new Error(indexPayload.error ?? "الفهرسة فشلت.");

      setDone(
        `اتفهرس «${title.trim()}»: ${indexPayload.pages} صفحة، ${indexPayload.chunks} تقطيع.`
      );
      setTitle("");
      setPublisher("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "حصل خطأ.");
      await refresh();
    } finally {
      setBusy(false);
      setStep("");
    }
  }

  async function remove(book: OwnerBook) {
    const ok = window.confirm(`حذف «${book.title}» من المخزن ومن الفهرس؟ الخطوة دي مش بترجع.`);
    if (!ok) return;
    setError("");
    setDone("");
    const response = await fetch(`/api/owner/books/${book.id}`, { method: "DELETE" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return setError(payload.error ?? "الحذف فشل.");
    setDone(`اتحذف «${book.title}».`);
    await refresh();
  }

  const inputClass =
    "w-full rounded-xl border border-owner-line bg-white px-3 py-2 text-sm font-semibold text-owner-ink outline-none focus:border-owner-brand";
  const labelClass = "mb-1 block text-xs font-bold text-owner-body";

  return (
    <div className="space-y-6">
      <form onSubmit={upload} className="rounded-2xl border border-owner-line bg-white p-5">
        <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-owner-ink">
          <UploadCloud size={18} aria-hidden="true" /> ارفع كتاب خارجي
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="book-title">اسم الكتاب</label>
            <input id="book-title" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: المعاصر في الفيزياء" />
          </div>
          <div>
            <label className={labelClass} htmlFor="book-publisher">الناشر</label>
            <input id="book-publisher" className={inputClass} value={publisher} onChange={(e) => setPublisher(e.target.value)} placeholder="مثال: المعاصر" />
          </div>
          <div>
            <label className={labelClass} htmlFor="book-type">نوع الكتاب</label>
            <select id="book-type" className={inputClass} value={bookType} onChange={(e) => setBookType(e.target.value as "شرح" | "أسئلة")}>
              <option value="شرح">شرح</option>
              <option value="أسئلة">أسئلة</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="book-stage">المرحلة</label>
            <select id="book-stage" className={inputClass} value={stageId} onChange={(e) => setStageId(e.target.value)}>
              {stages.map((stage) => (
                <option key={stage.id} value={stage.id}>{stage.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="book-grade">الصف</label>
            <select id="book-grade" className={inputClass} value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
              {gradeOptions.map((grade) => (
                <option key={grade.id} value={grade.id}>{grade.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="book-subject">المادة</label>
            <select id="book-subject" className={inputClass} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.name}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className={labelClass} htmlFor="book-file">ملف الكتاب (PDF)</label>
            <input
              id="book-file"
              ref={fileRef}
              type="file"
              accept="application/pdf"
              className={inputClass}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <p className="mt-1 text-xs font-semibold text-owner-body">
              الملف بيتخزن في مخزن خاص، مش في الكود. والفهرسة بتقرا النص منه، فالكتب اللي صور بس مش هتتفهرس.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl bg-owner-brand px-4 py-2 text-sm font-extrabold text-white disabled:opacity-60"
          >
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <UploadCloud size={16} aria-hidden="true" />}
            {busy ? "شغال…" : "ارفع وفهرس"}
          </button>
          {step ? <span className="text-xs font-bold text-owner-body">{step}</span> : null}
        </div>

        {error ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
            <XCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
          </p>
        ) : null}
        {done ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {done}
          </p>
        ) : null}
      </form>

      <div className="rounded-2xl border border-owner-line bg-white p-5">
        <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-owner-ink">
          <BookOpen size={18} aria-hidden="true" /> الكتب المفهرسة ({books.filter((b) => b.status === "indexed").length} من {books.length})
        </h2>

        {books.length === 0 ? (
          <p className="text-sm font-semibold text-owner-body">مفيش كتب لسه. أول كتاب ترفعه هو اللي بيفتح المرجع للنموذج.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-right text-sm">
              <thead>
                <tr className="border-b border-owner-line text-xs font-bold text-owner-body">
                  <th className="py-2">الكتاب</th>
                  <th className="py-2">الناشر</th>
                  <th className="py-2">التصنيف</th>
                  <th className="py-2">الصفحات</th>
                  <th className="py-2">التقاطيع</th>
                  <th className="py-2">الحجم</th>
                  <th className="py-2">الحالة</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {books.map((book) => (
                  <tr key={book.id} className="border-b border-owner-line/60 last:border-0">
                    <td className="py-2 font-bold text-owner-ink">{book.title}</td>
                    <td className="py-2 text-owner-body">{book.publisher}</td>
                    <td className="py-2 text-owner-body">
                      {book.grade_label} · {book.subject_label} · {book.book_type}
                    </td>
                    <td className="py-2 text-owner-body">{book.page_count ?? "—"}</td>
                    <td className="py-2 text-owner-body">{book.chunk_count}</td>
                    <td className="py-2 text-owner-body">{formatSize(book.byte_size)}</td>
                    <td className="py-2">
                      <span
                        className={
                          book.status === "indexed"
                            ? "rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700"
                            : book.status === "failed"
                              ? "rounded-full bg-red-50 px-2 py-1 text-xs font-bold text-red-700"
                              : "rounded-full bg-amber-50 px-2 py-1 text-xs font-bold text-amber-700"
                        }
                        title={book.index_note ?? undefined}
                      >
                        {STATUS_LABEL[book.status]}
                      </span>
                    </td>
                    <td className="py-2 text-left">
                      <button
                        type="button"
                        onClick={() => remove(book)}
                        className="inline-flex items-center gap-1 rounded-lg border border-owner-line px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50"
                      >
                        <Trash2 size={13} aria-hidden="true" /> حذف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
