"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, Loader2, Pencil, Trash2, UploadCloud, XCircle } from "lucide-react";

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
  origin_type: string | null;
  origin_note: string | null;
  active: boolean;
}

const ORIGIN_OPTIONS = ["اشتريته", "إذن من الناشر", "مصدر حكومي", "أخرى"] as const;

interface Detection {
  subject_label: string | null;
  grade_label: string | null;
  publisher: string | null;
  book_type: string | null;
  note: string | null;
  confidence?: Record<string, string>;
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

function detectionLine(detection: Detection | null): string {
  if (!detection) return "";
  const parts = [
    detection.grade_label,
    detection.subject_label,
    detection.publisher,
    detection.book_type,
  ].filter(Boolean);
  if (parts.length === 0) return "مقدرناش نحدد التصنيف من الملف، صحّحه من القايمة.";
  const unsure = detection.confidence
    ? Object.values(detection.confidence).filter((value) => value !== "high").length
    : 0;
  return `اتحدد تلقائيًا: ${parts.join(" · ")}${unsure > 0 ? ` — فيه ${unsure} حقل محتاج تأكيد` : ""}.`;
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
  const [file, setFile] = useState<File | null>(null);
  const [manual, setManual] = useState(false);
  const [stageId, setStageId] = useState(stages[0]?.id ?? "");
  const [gradeId, setGradeId] = useState("");
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [publisher, setPublisher] = useState("");
  const [bookType, setBookType] = useState<"" | "شرح" | "أسئلة">("");
  const [originType, setOriginType] = useState("");
  const [originNote, setOriginNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [detected, setDetected] = useState<Detection | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    stageId: "",
    gradeId: "",
    subjectId: "",
    publisher: "",
    bookType: "شرح",
    originType: "",
    originNote: "",
  });
  const fileRef = useRef<HTMLInputElement | null>(null);

  const gradeOptions = useMemo(
    () => grades.filter((grade) => !stageId || grade.stage_id === stageId),
    [grades, stageId]
  );
  const draftGrades = useMemo(
    () => grades.filter((grade) => !draft.stageId || grade.stage_id === draft.stageId),
    [grades, draft.stageId]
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
    setDetected(null);

    if (!file) return setError("اختار ملف PDF الأول.");

    setBusy(true);
    try {
      setStep("بنرفع الملف ونقرا أول صفحاته…");
      const form = new FormData();
      form.set("file", file);
      if (originType) form.set("originType", originType);
      if (originNote.trim()) form.set("originNote", originNote.trim());
      if (manual) {
        form.set("stageId", stageId);
        form.set("gradeId", gradeId);
        form.set("subjectId", subjectId);
        if (title.trim()) form.set("title", title.trim());
        if (publisher.trim()) form.set("publisher", publisher.trim());
        if (bookType) form.set("bookType", bookType);
      }

      const uploadResponse = await fetch("/api/owner/books", { method: "POST", body: form });
      const uploadPayload = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok) throw new Error(uploadPayload.error ?? "الرفع فشل.");

      const bookId = uploadPayload.book?.id as string | undefined;
      if (!bookId) throw new Error("الرفع رجع من غير معرّف كتاب.");

      if (uploadPayload.detection) setDetected(uploadPayload.detection as Detection);

      setStep("بنقرا الكتاب كله ونفهرسه…");
      const indexResponse = await fetch(`/api/owner/books/${bookId}/index`, { method: "POST" });
      const indexPayload = await indexResponse.json().catch(() => ({}));
      if (!indexResponse.ok) throw new Error(indexPayload.error ?? "الفهرسة فشلت.");

      setDone(
        `اتفهرس «${uploadPayload.book?.title ?? ""}»: ${indexPayload.pages} صفحة، ${indexPayload.chunks} تقطيع.`
      );
      setTitle("");
      setPublisher("");
      setBookType("");
      setOriginType("");
      setOriginNote("");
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

  function startEdit(book: OwnerBook) {
    const stage = stages.find((row) => row.name === book.stage_label);
    const grade = grades.find((row) => row.name === book.grade_label);
    const subject = subjects.find((row) => row.name === book.subject_label);
    setEditing(book.id);
    setDraft({
      stageId: stage?.id ?? stages[0]?.id ?? "",
      gradeId: grade?.id ?? "",
      subjectId: subject?.id ?? subjects[0]?.id ?? "",
      publisher: book.publisher,
      bookType: book.book_type === "أسئلة" ? "أسئلة" : "شرح",
      originType: book.origin_type ?? "",
      originNote: book.origin_note ?? "",
    });
  }

  async function saveEdit(book: OwnerBook) {
    setError("");
    const response = await fetch(`/api/owner/books/${book.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stageId: draft.stageId,
        gradeId: draft.gradeId,
        subjectId: draft.subjectId,
        publisher: draft.publisher,
        bookType: draft.bookType,
        originType: draft.originType,
        originNote: draft.originNote,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return setError(payload.error ?? "التعديل فشل.");
    setEditing(null);
    setDone(`اتصحح تصنيف «${book.title}».`);
    await refresh();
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
          <UploadCloud size={18} aria-hidden="true" /> ارفع كتابًا خارجيًا
        </h2>

        <div>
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
            ارفع الملف وخلاص: المنصة بتقرا أول صفحاته وتحدد المادة والصف والناشر ونوع الكتاب،
            وبتفهرسه على طول. الملف بيتخزن في مخزن خاص، مش في الكود.
          </p>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="book-origin">مصدر الكتاب</label>
            <select
              id="book-origin"
              className={inputClass}
              value={originType}
              onChange={(e) => setOriginType(e.target.value)}
            >
              <option value="">اختار المصدر</option>
              {ORIGIN_OPTIONS.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="book-origin-note">إثبات المصدر</label>
            <input
              id="book-origin-note"
              className={inputClass}
              value={originNote}
              onChange={(e) => setOriginNote(e.target.value)}
              placeholder="سطر واحد: فاتورة، إذن مكتوب، رقم صادر"
            />
          </div>
        </div>
        <p className="mt-2 rounded-xl bg-owner-canvas px-3 py-2 text-xs font-bold text-owner-body">
          الكتاب مش بيتفعّل غير لما المصدر والإثبات يتكتبوا. الكتاب المفعّل هو اللي الموديل بيسحب منه في الكويزات والملخصات ونماذج الامتحانات.
        </p>

        <label className="mt-4 flex items-center gap-2 text-xs font-bold text-owner-body">
          <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />
          هحدد التصنيف بنفسي بدل التعرّف التلقائي
        </label>

        {manual ? (
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="book-title">اسم الكتاب (اختياري)</label>
              <input id="book-title" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label className={labelClass} htmlFor="book-publisher">الناشر</label>
              <input id="book-publisher" className={inputClass} value={publisher} onChange={(e) => setPublisher(e.target.value)} />
            </div>
            <div>
              <label className={labelClass} htmlFor="book-type">نوع الكتاب</label>
              <select id="book-type" className={inputClass} value={bookType} onChange={(e) => setBookType(e.target.value as "" | "شرح" | "أسئلة")}>
                <option value="">تلقائي</option>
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
          </div>
        ) : null}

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
        {detected ? (
          <p className="mt-2 rounded-xl bg-owner-canvas px-3 py-2 text-xs font-bold text-owner-body">
            {detectionLine(detected)} لو غلط، اضغط «صحّح» في صف الكتاب.
          </p>
        ) : null}
      </form>

      <div className="rounded-2xl border border-owner-line bg-white p-5">
        <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-owner-ink">
          <BookOpen size={18} aria-hidden="true" /> الكتب ({books.filter((b) => b.status === "indexed").length} مفهرس من {books.length})
        </h2>

        {books.length === 0 ? (
          <p className="text-sm font-semibold text-owner-body">مفيش كتب لسه. أول كتاب ترفعه هو اللي بيفتح المرجع للنموذج.</p>
        ) : (
          <div className="space-y-3">
            {books.map((book) => (
              <div key={book.id} className="rounded-xl border border-owner-line/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-owner-ink">{book.title}</p>
                    <p className="mt-1 text-xs font-semibold text-owner-body">
                      {book.grade_label} · {book.subject_label} · {book.publisher} · {book.book_type}
                    </p>
                    <p className="mt-1 text-xs text-owner-body">
                      {book.page_count ?? "—"} صفحة · {book.chunk_count} تقطيع · {formatSize(book.byte_size)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        book.active
                          ? "rounded-full bg-emerald-600 px-2 py-1 text-xs font-bold text-white"
                          : "rounded-full bg-owner-canvas px-2 py-1 text-xs font-bold text-owner-body"
                      }
                      title={book.origin_note ?? "مفيش مصدر مسجل"}
                    >
                      {book.active ? "مفعّل" : "مش مفعّل"}
                    </span>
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
                    <button
                      type="button"
                      onClick={() => (editing === book.id ? setEditing(null) : startEdit(book))}
                      className="inline-flex items-center gap-1 rounded-lg border border-owner-line px-2 py-1 text-xs font-bold text-owner-ink hover:bg-owner-canvas"
                    >
                      <Pencil size={13} aria-hidden="true" /> صحّح
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(book)}
                      className="inline-flex items-center gap-1 rounded-lg border border-owner-line px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={13} aria-hidden="true" /> حذف
                    </button>
                  </div>
                </div>

                {editing === book.id ? (
                  <div className="mt-3 grid gap-3 border-t border-owner-line/60 pt-3 sm:grid-cols-2 lg:grid-cols-5">
                    <select
                      className={inputClass}
                      value={draft.stageId}
                      onChange={(e) => setDraft({ ...draft, stageId: e.target.value })}
                    >
                      {stages.map((stage) => (
                        <option key={stage.id} value={stage.id}>{stage.name}</option>
                      ))}
                    </select>
                    <select
                      className={inputClass}
                      value={draft.gradeId}
                      onChange={(e) => setDraft({ ...draft, gradeId: e.target.value })}
                    >
                      {draftGrades.map((grade) => (
                        <option key={grade.id} value={grade.id}>{grade.name}</option>
                      ))}
                    </select>
                    <select
                      className={inputClass}
                      value={draft.subjectId}
                      onChange={(e) => setDraft({ ...draft, subjectId: e.target.value })}
                    >
                      {subjects.map((subject) => (
                        <option key={subject.id} value={subject.id}>{subject.name}</option>
                      ))}
                    </select>
                    <input
                      className={inputClass}
                      value={draft.publisher}
                      onChange={(e) => setDraft({ ...draft, publisher: e.target.value })}
                      placeholder="الناشر"
                    />
                    <div className="flex gap-2">
                      <select
                        className={inputClass}
                        value={draft.bookType}
                        onChange={(e) => setDraft({ ...draft, bookType: e.target.value })}
                      >
                        <option value="شرح">شرح</option>
                        <option value="أسئلة">أسئلة</option>
                      </select>
                      <select
                        className={inputClass}
                        value={draft.originType}
                        onChange={(e) => setDraft({ ...draft, originType: e.target.value })}
                      >
                        <option value="">اختار المصدر</option>
                        {ORIGIN_OPTIONS.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                      <input
                        className={inputClass}
                        value={draft.originNote}
                        onChange={(e) => setDraft({ ...draft, originNote: e.target.value })}
                        placeholder="إثبات المصدر"
                      />
                      <button
                        type="button"
                        onClick={() => saveEdit(book)}
                        className="shrink-0 rounded-xl bg-owner-brand px-3 py-2 text-xs font-extrabold text-white"
                      >
                        احفظ
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
