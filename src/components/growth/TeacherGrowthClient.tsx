"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useEffect, useState } from "react";
import { SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { useToast } from "@/components/Toast";
import { PROMO_SENTENCE, STUDENT_TERM, STUDENT_TIERS } from "@/lib/pricing";
import { PROMO_PLAN_LABELS, type PromoPlanKey, type TeacherPromoTermView } from "@/lib/growth";

interface Props {
  code: string;
  teacherName: string;
  /** شروطه الفعلية لكل باقة إن خصصها المالك له. */
  terms?: TeacherPromoTermView[];
  isActive?: boolean;
}

/** كود ورابط وQR المدرس + رسالة واتساب جاهزة للنسخ (من غير إرسال آلي). */
export default function TeacherGrowthClient(props: Props) {
  const [link, setLink] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const toast = useToast();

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
    const done = () => {
      setCopied(label);
      window.setTimeout(() => setCopied(null), 2000);
      toast(label === "code" ? "اتنسخ كود البرومو ✓" : label === "link" ? "اتنسخ رابط طلابك ✓" : "اتنسخت الرسالة ✓");
    };
    try {
      await navigator.clipboard.writeText(text);
      done();
      return;
    } catch {
      // حافظة المتصفح مقفولة (صلاحية/سياق غير آمن): بديل textarea مؤقت.
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      if (!ok) throw new Error("copy failed");
      done();
    } catch {
      setCopied(null);
      toast("النسخ ما نفعش من المتصفح — حدّد النص وانسخه يدويًا", "info");
    }
  }

  const termFor = (key: PromoPlanKey) => props.terms?.find((term) => term.plan_key === key);
  const smartFinal = termFor("smart")?.final_amount ?? STUDENT_TIERS[1].promo;
  const termFinal = termFor("term")?.final_amount ?? STUDENT_TERM.promo;
  const campFinal = termFor("camp")?.final_amount ?? STUDENT_TIERS[2].promo;
  const anyCustomized = props.terms?.some((term) => term.customized) ?? false;
  const commissionLabel = anyCustomized
    ? `عمولتك: ذكية ${termFor("smart")?.commission_amount ?? 20} / ترم ${termFor("term")?.commission_amount ?? 60} / معسكر ${termFor("camp")?.commission_amount ?? 40} جنيهًا`
    : "عمولتك 20/60/40 جنيهًا";
  const valueLabel = (kind: string, value: number) =>
    kind === "percent" ? `${value}%` : `${value} جنيهًا`;

  const message = [
    `أهلًا بيكم، أنا ${props.teacherName}.`,
    `سجّلوا في نظملي من الرابط ده: ${link}`,
    `واستخدموا كود ${props.code} عند تفعيل الباقة عشان تدفعوا سعر برومو على أول دفعة: الذكية ${smartFinal} والترم ${termFinal} والمعسكر ${campFinal} جنيهًا.`,
    "هتلاقوا بنك أسئلة مشروح ومراجعة لأخطائكم وخطة مذاكرة لشعبتكم.",
  ].join("\n");

  return (
    <SectionCard
      title="كودك ورابط طلابك"
      subtitle="الكود ده بتاعك إنت: تملكه وتشاركه مع طلابك، ومش بتدخله أبدًا في تسجيلك أو اشتراكك"
      icon="ticket"
      tone="teal"
      action={
        <span className="flex flex-wrap gap-2">
          <StatusPill tone="teal">
            <DemoIcon name="badgePercent" size={14} aria-hidden="true" />
            سعر برومو ثابت لطالبك
          </StatusPill>
          <StatusPill tone="violet">
            <DemoIcon name="coins" size={14} aria-hidden="true" />
            {commissionLabel}
          </StatusPill>
        </span>
      }
      bodyClassName="space-y-4 p-4 sm:p-5"
    >
      <p className="text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
        {anyCustomized
          ? "إدارة نظملي مخصصة شروط برومو لحسابك، وهي اللي بتتطبق على أول دفعة لطالبك بدل الافتراضي العام، وعمولتك بتتصرف بعد إكمال أول شهر أو انتهاء استرداد الترم. مفيش خصم ولا عمولة على التجديدات."
          : PROMO_SENTENCE}{" "}
        حالة العمولة — مؤجلة أو مستحقة أو معتمدة أو اتصرفت أو ملغاة — بتظهر هنا في إعداداتك الشخصية.
        {props.isActive === false ? " كودك موقوف حاليًا من الإدارة، فمش هيتطبق على دفعات جديدة لحد ما يتفعّل تاني." : ""}
      </p>
      {anyCustomized && props.terms ? (
        <ul className="space-y-2 text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">
          {props.terms.map((term) => (
            <li key={term.plan_key}>
              <strong>{PROMO_PLAN_LABELS[term.plan_key]}:</strong> قائمة {term.list_amount}،
              طالبك يدفع {term.final_amount} جنيهًا على أول دفعة
              {term.customized
                ? ` (خصم ${valueLabel(term.discount_kind, term.discount_value)})`
                : " (افتراضي عام)"}
              ، وعمولتك {term.commission_amount} جنيهًا
              {term.customized
                ? ` (${valueLabel(term.commission_kind, term.commission_value)}${term.commission_kind === "percent" ? " من المدفوع" : ""})`
                : ""}
              .
            </li>
          ))}
        </ul>
      ) : null}

      <div className="bg-[linear-gradient(120deg,#0a2154,#1457e6_75%,#0bb39a_140%)] flex flex-wrap items-center gap-4 rounded-[18px] px-5 py-4 text-white">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-white/55">كود الخصم بتاع طلابك</p>
          <code dir="ltr" className="mt-1 block truncate text-left font-latin text-3xl font-extrabold tracking-[0.14em] text-white">
            {props.code}
          </code>
        </div>
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-[12px] bg-[#1457e6] px-4 py-2 text-sm font-extrabold text-white shadow-[0_4px_0_#1e40af] transition-colors hover:bg-[#0d43b8]"
          onClick={() => copy("code", props.code)}
        >
          <DemoIcon name={copied === "code" ? "check" : "copy"} size={16} aria-hidden="true" /> {copied === "code" ? "اتنسخ ✓" : "انسخ الكود"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-2 rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3.5 py-2.5">
          <DemoIcon name="link" size={16} aria-hidden="true" className="shrink-0 text-[light-dark(#0d43b8,#9dc2ff)]" />
          <code dir="ltr" className="min-w-0 flex-1 truncate text-left text-sm text-[light-dark(#334155,#c3d2ea)]">
            {link || "…"}
          </code>
        </span>
        <button type="button" className="nz-ghost-btn px-4" onClick={() => copy("link", link)} disabled={!link}>
          <DemoIcon name="copy" size={16} aria-hidden="true" /> {copied === "link" ? "اتنسخ" : "انسخ الرابط"}
        </button>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        {qr ? (
          <figure className="space-y-2 rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-3 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR رابط تسجيل طلاب ${props.teacherName}`} width={180} height={180} loading="lazy" decoding="async" className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] nz-qr-white p-2" />
            <figcaption className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">اطبعه وحطه في السنتر أو المذكرة</figcaption>
            <a href={qr} download={`nazemly-${props.code}.png`} className="nz-ghost-btn px-4">
              <DemoIcon name="download" size={16} aria-hidden="true" /> نزّل QR
            </a>
          </figure>
        ) : null}
        <div className="min-w-64 flex-1 space-y-2">
          <h3 className="text-[0.9375rem] font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">رسالة واتساب جاهزة لطلابك</h3>
          <pre className="whitespace-pre-wrap rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-4 text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">{message}</pre>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="nz-ghost-btn min-h-11 px-4" onClick={() => copy("message", message)}>
              <DemoIcon name="copy" size={16} aria-hidden="true" /> {copied === "message" ? "اتنسخت" : "انسخ الرسالة"}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="nz-btn nz-teal nz-sm min-h-11 px-4"
            >
              <DemoIcon name="message" size={16} aria-hidden="true" /> شارك على واتساب
            </a>
          </div>
          <p className="text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
            المشاركة بتفتح واتسابك إنت وانت تختار تبعت لمين — مفيش إرسال آلي من المنصة.
            وإنت كمدرس ما بتدخلش كود برومو أبدًا في تسجيلك أو اشتراكك؛ الكود ده لطلابك بس.
          </p>
        </div>
      </div>
    </SectionCard>
  );
}
