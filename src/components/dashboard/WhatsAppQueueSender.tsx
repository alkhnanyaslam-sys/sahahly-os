"use client";

import { useMemo, useState } from "react";
import { Check, MessageCircle, SkipForward } from "lucide-react";
import { whatsappUrl } from "@/lib/whatsapp-link";
import { toArabicDigits } from "@/lib/utils";
import { AvatarInitials, EmptyState, ProgressBar, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";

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
      <SectionCard title={title} icon={MessageCircle} tone="teal" ariaLabel={title}>
        <EmptyState icon={MessageCircle} tone="teal" title={emptyText} />
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title={title}
      subtitle="واحدًا تلو الآخر من واتسابك إنت — المنصة ما بتبعتش حاجة لوحدها أبدًا"
      icon={MessageCircle}
      tone="teal"
      ariaLabel={title}
      action={
        started && !done ? (
          <span aria-live="polite">
            <StatusPill tone="blue" dot={false}>
              {toArabicDigits(index + 1)} من {toArabicDigits(total)}
            </StatusPill>
          </span>
        ) : (
          <StatusPill tone="quiet" dot={false}>
            {toArabicDigits(total)} في القائمة
          </StatusPill>
        )
      }
      bodyClassName="p-4 sm:p-5"
    >
      <p className="text-sm leading-7 text-ink-soft">
        الرسائل بتتفتح واحدة واحدة في واتسابك على محادثة ولي الأمر، وإنت اللي بتضغط إرسال،
        وتقدر تتخطى أي حد وتكمل.
      </p>

      {!started ? (
        <button
          type="button"
          className="btn-teal mt-4 min-h-11 px-4"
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
          <ProgressBar value={(index / total) * 100} tone="teal" label="تقدم الإرسال" />
          <p className="flex items-center gap-2.5 text-sm text-ink">
            <AvatarInitials name={current.studentName} tone="teal" />
            <span>
              اللي جاي: <strong className="font-extrabold">{current.studentName}</strong>
              <span className="block text-xs text-ink-muted">الرسالة هتروح لولي أمره على واتسابك</span>
            </span>
          </p>
          <pre className="whitespace-pre-wrap rounded-card border border-line bg-surface-raised p-4 text-sm leading-7 text-ink-soft">
            {current.message}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => advance("sent")}
                className="btn-teal min-h-11 px-4"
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
    </SectionCard>
  );
}
