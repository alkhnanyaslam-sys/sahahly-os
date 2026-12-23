"use client";

import { useMemo, useState } from "react";
import { Check, MessageCircle, SkipForward } from "lucide-react";
import { whatsappUrl } from "@/lib/whatsapp-link";
import { toArabicDigits } from "@/lib/utils";

export interface WhatsAppQueueItem {
  id: string;
  /** اسم الطالب (الرسالة بتروح لولي أمره). */
  studentName: string;
  /** رقم واتساب ولي الأمر كما هو مخزّن؛ التطبيع بيحصل هنا. */
  parentPhone: string | null | undefined;
  /** نص الرسالة الجاهز لهذا الطالب. */
  message: string;
}

/**
 * إرسال مجموعة واحدًا تلو الآخر من واتساب المدرس نفسه:
 * كل ضغطة تفتح محادثة ولي الأمر في واتساب المدرس على رسالة جاهزة،
 * وهو يضغط إرسال هناك بنفسه. مفيش إرسال تلقائي من المنصة أبدًا.
 * عدّاد تقدم «٣ من ٨» وتخطي لأي طالب، واللي رقمه مش صالح بيظهر بسبب واضح.
 */
export default function WhatsAppQueueSender({
  title,
  items,
  emptyText = "مفيش حد تبعتله دلوقتي.",
}: {
  title: string;
  items: WhatsAppQueueItem[];
  emptyText?: string;
}) {
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState(0);
  const [skipped, setSkipped] = useState(0);
  const [started, setStarted] = useState(false);

  const total = items.length;
  const current = started && index < total ? items[index] : null;
  const href = useMemo(
    () => (current ? whatsappUrl(current.parentPhone, current.message) : null),
    [current]
  );
  const done = started && index >= total;

  function advance(kind: "sent" | "skipped") {
    if (kind === "sent") setSent((value) => value + 1);
    else setSkipped((value) => value + 1);
    setIndex((value) => value + 1);
  }

  function restart() {
    setIndex(0);
    setSent(0);
    setSkipped(0);
    setStarted(false);
  }

  if (total === 0) {
    return (
      <section className="card px-5 py-5" aria-label={title}>
        <h2 className="text-base font-bold text-ink">{title}</h2>
        <p className="mt-2 text-sm text-ink-muted">{emptyText}</p>
      </section>
    );
  }

  return (
    <section className="card px-5 py-5" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">{title}</h2>
        {started && !done ? (
          <span className="badge badge-sky tabular-nums" aria-live="polite">
            {toArabicDigits(index + 1)} من {toArabicDigits(total)}
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-sm leading-7 text-ink-soft">
        الرسائل بتتفتح واحدة واحدة في واتسابك إنت على محادثة ولي الأمر، وإنت اللي بتضغط
        إرسال. المنصة ما بتبعتش حاجة لوحدها.
      </p>

      {!started ? (
        <button
          type="button"
          className="btn-primary mt-4 min-h-11 px-4"
          onClick={() => setStarted(true)}
        >
          <MessageCircle size={16} aria-hidden="true" />
          ابدأ الإرسال ({toArabicDigits(total)})
        </button>
      ) : done ? (
        <div className="mt-4 space-y-3">
          <p className="alert-success px-3 py-2 text-sm" role="status">
            خلصت القائمة: فتحت {toArabicDigits(sent)} محادثة
            {skipped > 0 ? ` وتخطيت ${toArabicDigits(skipped)}` : ""} من {toArabicDigits(total)}.
          </p>
          <button type="button" className="btn btn-secondary min-h-11 px-4" onClick={restart}>
            ابدأ من الأول
          </button>
        </div>
      ) : current ? (
        <div className="mt-4 space-y-3">
          <div
            className="h-2 overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={index}
            aria-label="تقدم الإرسال"
          >
            <div
              className="h-full bg-success-600 transition-all"
              style={{ width: `${Math.round((index / total) * 100)}%` }}
            />
          </div>
          <p className="text-sm text-ink">
            اللي جاي: <strong>{current.studentName}</strong>
          </p>
          <pre className="whitespace-pre-wrap rounded-lg bg-surface-muted p-4 text-sm leading-7 text-ink-soft">
            {current.message}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => advance("sent")}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-success-100 bg-success-50 px-4 py-2 text-sm font-semibold text-success-700 hover:bg-success-100"
              >
                <MessageCircle size={16} aria-hidden="true" />
                افتح واتساب ولي أمر {current.studentName}
              </a>
            ) : (
              <span className="text-sm font-semibold text-danger-700" role="status">
                مفيش رقم واتساب صالح لولي أمر {current.studentName} — تخطاه وكمل.
              </span>
            )}
            <button
              type="button"
              className="btn btn-secondary min-h-11 px-4"
              onClick={() => advance("skipped")}
            >
              <SkipForward size={16} aria-hidden="true" />
              تخطي
            </button>
            <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
              <Check size={14} aria-hidden="true" />
              اتفتح {toArabicDigits(sent)} · اتخطى {toArabicDigits(skipped)}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
