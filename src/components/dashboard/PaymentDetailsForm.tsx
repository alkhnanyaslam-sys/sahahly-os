"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";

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
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card overflow-hidden">
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-lg font-bold text-ink">بيانات التحويل</h2>
        <p className="mt-1 max-w-2xl text-xs leading-6 text-ink-muted">
          الرقم ده بيظهر للطالب في صفحة مدفوعاته بس، ومعاه اسم المحفظة، عشان يحوّل عليه ويبعت إثبات التحويل.
          لو سبت الرقم فاضي، الصفحة بتقول للطالب يكلّمك.
        </p>
      </div>
      <form onSubmit={save} className="grid gap-3 px-5 py-4 md:grid-cols-2">
        <label htmlFor="payment-number" className="text-xs font-semibold text-ink-soft">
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
        <label htmlFor="payment-wallet" className="text-xs font-semibold text-ink-soft">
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
          {saved ? <span className="text-xs font-semibold text-success-700">تم الحفظ</span> : null}
        </div>
      </form>
      {error ? <p className="px-5 pb-4 text-sm text-danger-700">{error}</p> : null}
    </section>
  );
}
