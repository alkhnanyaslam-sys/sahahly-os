"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { SUMMARY_KINDS, STUDENT_SUMMARY_KINDS, type StudentSummaryKind } from "@/lib/summary-kinds";

export interface MaterialOption {
  id: string;
  file_name: string;
  page_count: number | null;
}

export default function SummaryGeneratorForm({
  subjects,
  defaultSubject,
  materials,
}: {
  subjects: { id: string; name: string }[];
  defaultSubject: string;
  materials: MaterialOption[];
}) {
  const router = useRouter();

  const [subject, setSubject] = useState(defaultSubject);
  const [topic, setTopic] = useState("");
  const [kind, setKind] = useState<StudentSummaryKind>("detailed");
  const [source, setSource] = useState<"material" | "topic">(
    materials.length > 0 ? "material" : "topic"
  );
  const [materialId, setMaterialId] = useState(materials[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [paymentNeeded, setPaymentNeeded] = useState(false);
  const [generating, setGenerating] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (generating) return;
    setError(null);
    setPaymentNeeded(false);

    if (!subject) {
      setError("اختار المادة.");
      return;
    }
    if (source === "material" && !materialId) {
      setError("اختار الملف اللي عايز تلخص منه.");
      return;
    }
    if (source === "topic" && !topic.trim()) {
      setError("اكتب الدرس أو الموضوع.");
      return;
    }

    setGenerating(true);
    try {
      const response = await fetch("/api/student/summaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          kind,
          ...(source === "material" ? { material_id: materialId } : {}),
          ...(topic.trim() ? { topic: topic.trim() } : {}),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; id?: string };

      if (!response.ok || !body.id) {
        setError(body.error ?? "مقدرناش نعمل الملخص. جرّب تاني.");
        setPaymentNeeded(response.status === 402);
        setGenerating(false);
        return;
      }

      router.push(`/student/summaries/${body.id}`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setGenerating(false);
    }
  }

  if (generating) {
    return (
      <div className="panel mt-4 p-5 sm:p-7">
        <div className="py-6" role="status" aria-live="polite" aria-busy="true">
          <p className="text-center text-lg font-bold text-ink">بنجهّز الملخص…</p>
          <p className="mt-1 text-center text-sm text-ink-muted">ممكن ياخد لحد نص دقيقة.</p>
          <div className="mt-6 space-y-2.5">
            <div className="skeleton h-6 w-1/2" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-2/3" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="panel mt-4 space-y-5 p-5 sm:p-7" noValidate>
      <div>
        <label htmlFor="summary-subject" className="label">
          المادة
        </label>
        <select
          id="summary-subject"
          className="input"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        >
          {subjects.map((item) => (
            <option key={item.id} value={item.name}>
              {item.name}
            </option>
          ))}
        </select>
      </div>

      <fieldset>
        <legend className="label">الملخص من إيه؟</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setSource("material")}
            disabled={materials.length === 0}
            aria-pressed={source === "material"}
            data-state={source === "material" ? "selected" : undefined}
            className="option h-full flex-col items-start gap-0 disabled:opacity-50"
          >
            <span className="text-sm font-bold text-ink">
              من ملف من ملفاتي
            </span>
            <span className="mt-1 block text-xs leading-5 text-ink-muted">
              {materials.length > 0
                ? "الملخص من نص الملف نفسه، وممكن تشوف الاقتباس اللي جاي منه."
                : "مفيش ملفات مقروءة عندك. ارفع واحد من «موادي» الأول."}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSource("topic")}
            aria-pressed={source === "topic"}
            data-state={source === "topic" ? "selected" : undefined}
            className="option h-full flex-col items-start gap-0"
          >
            <span className="text-sm font-bold text-ink">
              ملخص عام
            </span>
            <span className="mt-1 block text-xs leading-5 text-ink-muted">
              من غير ملف. الملخص بيتكتب من معرفة عامة، ومش من مذكرتك.
            </span>
          </button>
        </div>
      </fieldset>

      {source === "material" && materials.length > 0 ? (
        <div>
          <label htmlFor="summary-material" className="label">
            الملف
          </label>
          <select
            id="summary-material"
            className="input"
            value={materialId}
            onChange={(event) => setMaterialId(event.target.value)}
          >
            {materials.map((item) => (
              <option key={item.id} value={item.id}>
                {item.file_name}
                {item.page_count ? ` · ${item.page_count} صفحة` : ""}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div>
        <label htmlFor="summary-topic" className="label">
          الدرس أو الموضوع {source === "topic" ? "" : "(اختياري)"}
        </label>
        <input
          id="summary-topic"
          className="input"
          placeholder="مثال: المعادلات من الدرجة الثانية"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          maxLength={200}
        />
      </div>

      <fieldset>
        <legend className="label">نوع الملخص</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {STUDENT_SUMMARY_KINDS.map((id) => {
            const spec = SUMMARY_KINDS[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => setKind(id)}
                aria-pressed={kind === id}
                data-state={kind === id ? "selected" : undefined}
                className="option h-full flex-col items-start gap-0"
              >
                <span className="block text-sm font-bold text-ink">{spec.label}</span>
                <span className="mt-1 block text-xs leading-5 text-ink-muted">{spec.hint}</span>
                <span className="mt-1 block text-[11px] text-ink-muted">{spec.when}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {error ? (
        <div
          role="alert"
          className="alert-error"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {error}
            {paymentNeeded ? (
              <>
                {" "}
                <Link href="/student/payments" className="font-bold underline">
                  صفحة الاشتراك
                </Link>
              </>
            ) : null}
          </span>
        </div>
      ) : null}

      <button type="submit" className="btn-primary w-full">
        جهّز الملخص
      </button>

      <p className="text-center text-xs text-ink-muted">
        الملخص تلخيص، مش النص الأصلي. راجعه مع مذكرتك قبل ما تعتمد عليه.
      </p>
    </form>
  );
}
