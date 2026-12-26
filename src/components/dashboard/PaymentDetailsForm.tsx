"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export default function PaymentDetailsForm({
  paymentNumber,
  paymentWallet,
}: {
  paymentNumber: string;
  paymentWallet: string;
}) {
  const router = useRouter();
  const [number, setNumber] = useState(paymentNumber);
  const [wallet, setWallet] = useState(paymentWallet);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      const response = await fetch("/api/teacher/payment-details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment_number: number, payment_wallet: wallet }),
      });
      if (!response.ok) {
        setError(await readError(response, "مقدرناش نحفظ بيانات التحويل. جرّب تاني."));
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="بيانات التحويل"
      subtitle="الرقم بيظهر للطالب في صفحة مدفوعاته بس مع اسم المحفظة عشان يحوّل ويبعت إثبات التحويل — ولو فاضي، الصفحة بتقوله يكلّمك"
      icon="landmark"
      tone="violet"
    >
      <form onSubmit={save} className="grid gap-3 p-4 sm:p-5 md:grid-cols-2">
        <label htmlFor="payment-number" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)] text-xs">
          رقم التحويل
          <input
            id="payment-number"
            className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full font-latin text-left"
            dir="ltr"
            inputMode="tel"
            placeholder="01xxxxxxxxx"
            value={number}
            onChange={(event) => setNumber(event.target.value)}
          />
        </label>
        <label htmlFor="payment-wallet" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)] text-xs">
          اسم المحفظة أو الخدمة
          <input
            id="payment-wallet"
            className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full text-right"
            dir="rtl"
            placeholder="مثال: فودافون كاش / إنستاباي"
            value={wallet}
            onChange={(event) => setWallet(event.target.value)}
            maxLength={60}
          />
        </label>
        <div className="md:col-span-2 flex items-center gap-3">
          <button type="submit" className="nz-btn nz-sm" disabled={busy}>
            <DemoIcon name="save" size={16} aria-hidden="true" />
            احفظ
          </button>
          {saved ? <span role="status"><StatusPill tone="success">اتحفظ</StatusPill></span> : null}
        </div>
      </form>
      {error ? <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)] mx-5 mb-4">{error}</p> : null}
    </SectionCard>
  );
}
