"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Landmark, Save } from "lucide-react";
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
      icon={Landmark}
      tone="violet"
    >
      <form onSubmit={save} className="grid gap-3 p-4 sm:p-5 md:grid-cols-2">
        <label htmlFor="payment-number" className="label text-xs">
          رقم التحويل
          <input
            id="payment-number"
            className="input mt-1 w-full font-latin text-left"
            dir="ltr"
            inputMode="tel"
            placeholder="01xxxxxxxxx"
            value={number}
            onChange={(event) => setNumber(event.target.value)}
          />
        </label>
        <label htmlFor="payment-wallet" className="label text-xs">
          اسم المحفظة أو الخدمة
          <input
            id="payment-wallet"
            className="input mt-1 w-full text-right"
            dir="rtl"
            placeholder="مثال: فودافون كاش / إنستاباي"
            value={wallet}
            onChange={(event) => setWallet(event.target.value)}
            maxLength={60}
          />
        </label>
        <div className="md:col-span-2 flex items-center gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>
            <Save size={16} aria-hidden="true" />
            احفظ
          </button>
          {saved ? <span role="status"><StatusPill tone="success">اتحفظ</StatusPill></span> : null}
        </div>
      </form>
      {error ? <p role="alert" className="alert-error mx-5 mb-4">{error}</p> : null}
    </SectionCard>
  );
}
