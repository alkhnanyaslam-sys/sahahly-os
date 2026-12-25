"use client";

import { useEffect, useState } from "react";
import { BadgePercent, Copy, Download, HandCoins, Link2, MessageCircle, TicketPercent } from "lucide-react";
import { SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";

interface Props {
  code: string;
  discountPercent: number;
  commissionPercent: number;
  teacherName: string;
}

/** كود ورابط وQR المدرس + رسالة واتساب جاهزة للنسخ (من غير إرسال آلي). */
export default function TeacherGrowthClient(props: Props) {
  const [link, setLink] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const url = `${window.location.origin}/r/${encodeURIComponent(props.code)}`;
    setLink(url);
    (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        setQr(await QRCode.toDataURL(url, { width: 320, margin: 2 }));
      } catch {
        setQr(null);
      }
    })();
  }, [props.code]);

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  const message = [
    `أهلًا بيكم، أنا ${props.teacherName}.`,
    `سجّلوا في نظملي من الرابط ده: ${link}`,
    `واستخدموا كود الخصم ${props.code} عند تفعيل الباقة عشان تاخدوا خصم ${props.discountPercent}%.`,
    "هتلاقوا بنك أسئلة مشروح ومراجعة لأخطائكم وخطة مذاكرة لشعبتكم.",
  ].join("\n");

  return (
    <SectionCard
      title="كودك ورابط طلابك"
      subtitle="الكود ده بتاعك إنت: تملكه وتشاركه مع طلابك، ومش بتدخله أبدًا في تسجيلك أو اشتراكك"
      icon={TicketPercent}
      tone="teal"
      action={
        <span className="flex flex-wrap gap-2">
          <StatusPill tone="teal">
            <BadgePercent size={14} aria-hidden="true" />
            خصم الطالب {props.discountPercent}%
          </StatusPill>
          <StatusPill tone="violet">
            <HandCoins size={14} aria-hidden="true" />
            عمولتك {props.commissionPercent}%
          </StatusPill>
        </span>
      }
      bodyClassName="space-y-4 p-4 sm:p-5"
    >
      <p className="text-sm leading-7 text-ink-soft">
        الطالب اللي يفعّل باقته بكودك بياخد خصم {props.discountPercent}%، وإنت بتاخد
        عمولة {props.commissionPercent}% مرة واحدة بس في العمر لكل طالب، وعلى أول دفعة
        للطالب فقط لو كانت بكودك واعتمدتها الإدارة. مفيش عمولة على التجديدات أو أي
        دفعة بعد كده. العمولة بتظهر هنا في إعداداتك الشخصية وبتتصرف بالاتفاق على واتساب.
      </p>

      <div className="sidebar-navy flex flex-wrap items-center gap-4 rounded-panel px-5 py-4 text-white">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-white/55">كود الخصم بتاع طلابك</p>
          <code dir="ltr" className="mt-1 block truncate text-left font-latin text-3xl font-extrabold tracking-[0.14em] text-white">
            {props.code}
          </code>
        </div>
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-control bg-[var(--primary)] px-4 py-2 text-sm font-extrabold text-white shadow-[0_4px_0_#1e40af] transition-colors hover:bg-[var(--primary-hover)]"
          onClick={() => copy("code", props.code)}
        >
          <Copy size={16} aria-hidden="true" /> {copied === "code" ? "اتنسخ" : "انسخ الكود"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-2 rounded-control border border-line bg-surface-raised px-3.5 py-2.5">
          <Link2 size={16} aria-hidden="true" className="shrink-0 text-[var(--primary-hover)]" />
          <code dir="ltr" className="min-w-0 flex-1 truncate text-left text-sm text-ink-soft">
            {link || "…"}
          </code>
        </span>
        <button type="button" className="btn btn-secondary px-4" onClick={() => copy("link", link)} disabled={!link}>
          <Copy size={16} aria-hidden="true" /> {copied === "link" ? "اتنسخ" : "انسخ الرابط"}
        </button>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        {qr ? (
          <figure className="space-y-2 rounded-card border border-line bg-surface-raised p-3 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR رابط تسجيل طلاب ${props.teacherName}`} width={180} height={180} className="rounded-control border border-line nz-qr-white p-2" />
            <figcaption className="text-xs text-ink-muted">اطبعه وحطه في السنتر أو المذكرة</figcaption>
            <a href={qr} download={`nazemly-${props.code}.png`} className="btn btn-secondary px-4">
              <Download size={16} aria-hidden="true" /> نزّل QR
            </a>
          </figure>
        ) : null}
        <div className="min-w-64 flex-1 space-y-2">
          <h3 className="text-[0.9375rem] font-extrabold text-ink">رسالة واتساب جاهزة لطلابك</h3>
          <pre className="whitespace-pre-wrap rounded-card border border-line bg-surface-raised p-4 text-sm leading-7 text-ink-soft">{message}</pre>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary min-h-11 px-4" onClick={() => copy("message", message)}>
              <Copy size={16} aria-hidden="true" /> {copied === "message" ? "اتنسخت" : "انسخ الرسالة"}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-teal min-h-11 px-4"
            >
              <MessageCircle size={16} aria-hidden="true" /> شارك على واتساب
            </a>
          </div>
          <p className="text-xs leading-6 text-ink-muted">
            المشاركة بتفتح واتسابك إنت وانت تختار تبعت لمين — مفيش إرسال آلي من المنصة.
            وإنت كمدرس ما بتدخلش كود برومو أبدًا في تسجيلك أو اشتراكك؛ الكود ده لطلابك بس.
          </p>
        </div>
      </div>
    </SectionCard>
  );
}
