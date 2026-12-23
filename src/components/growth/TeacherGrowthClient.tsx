"use client";

import { useEffect, useState } from "react";
import { Copy, Download, MessageCircle } from "lucide-react";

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
    `واستخدموا كود الخصم ${props.code} عند طلب الاشتراك عشان تاخدوا خصم ${props.discountPercent}% على أول اشتراك.`,
    "هتلاقوا بنك أسئلة مشروح ومراجعة لأخطائكم وخطة مذاكرة لشعبتكم.",
  ].join("\n");

  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="text-lg font-extrabold text-ink">كودك ورابط طلابك</h2>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          الطالب اللي يسجل من رابطك ويطلب الاشتراك بكودك بياخد خصم {props.discountPercent}% على
          أول اشتراك، وإنت بتاخد عمولة {props.commissionPercent}% من قيمة الدفع بعد اعتماد
          الإدارة. العمولة بتظهر هنا وبتتصرف بالاتفاق على واتساب.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <code dir="ltr" className="rounded-lg bg-surface-muted px-4 py-2 text-lg font-extrabold tracking-wide text-ink">
          {props.code}
        </code>
        <button type="button" className="btn btn-secondary px-4" onClick={() => copy("code", props.code)}>
          <Copy className="h-4 w-4" aria-hidden /> {copied === "code" ? "اتنسخ" : "انسخ الكود"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <code dir="ltr" className="min-w-0 flex-1 truncate rounded-lg bg-surface-muted px-4 py-2 text-sm text-ink-soft">
          {link || "…"}
        </code>
        <button type="button" className="btn btn-secondary px-4" onClick={() => copy("link", link)} disabled={!link}>
          <Copy className="h-4 w-4" aria-hidden /> {copied === "link" ? "اتنسخ" : "انسخ الرابط"}
        </button>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        {qr ? (
          <figure className="space-y-2 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR رابط تسجيل طلاب ${props.teacherName}`} width={180} height={180} className="rounded-lg border border-line bg-white p-2" />
            <figcaption className="text-xs text-ink-muted">اطبعه وحطه في السنتر أو المذكرة</figcaption>
            <a href={qr} download={`nazemly-${props.code}.png`} className="btn btn-secondary px-4">
              <Download className="h-4 w-4" aria-hidden /> نزّل QR
            </a>
          </figure>
        ) : null}
        <div className="min-w-64 flex-1 space-y-2">
          <h3 className="text-sm font-extrabold text-ink">رسالة واتساب جاهزة لطلابك</h3>
          <pre className="whitespace-pre-wrap rounded-lg bg-surface-muted p-4 text-sm leading-7 text-ink-soft">{message}</pre>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary min-h-11 px-4" onClick={() => copy("message", message)}>
              <Copy className="h-4 w-4" aria-hidden /> {copied === "message" ? "اتنسخت" : "انسخ الرسالة"}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-success-100 bg-success-50 px-4 py-2 text-sm font-semibold text-success-700 hover:bg-success-100"
            >
              <MessageCircle className="h-4 w-4" aria-hidden /> شارك على واتساب
            </a>
          </div>
          <p className="text-xs text-ink-muted">
            المشاركة بتفتح واتسابك إنت وانت تختار تبعت لمين — مفيش إرسال آلي من المنصة.
            وإنت كمدرس ما بتدخلش كود برومو أبدًا في تسجيلك أو اشتراكك؛ الكود ده لطلابك بس.
          </p>
        </div>
      </div>
    </section>
  );
}
