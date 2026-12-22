"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";

export function IdleTimeoutForm({ initialMinutes }: { initialMinutes: number }) {
  const router = useRouter();
  const [minutes, setMinutes] = useState(String(initialMinutes));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const value = Number(minutes);
    if (!Number.isInteger(value) || value < 5 || value > 720) {
      setError("المدة لازم تكون عدد صحيح بين 5 و720 دقيقة (12 ساعة).");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/owner/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner_idle_timeout_minutes: value }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "الحفظ فشل.");
      setMessage("اتحفظت. هتطبق على جلسات دخول المالك الجاية.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصل خطأ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block max-w-xs">
        <span className="label">مدة جلسة المالك القصوى (بالدقائق)</span>
        <input
          className="input tabular-nums"
          type="number"
          min={5}
          max={720}
          step={5}
          value={minutes}
          onChange={(event) => setMinutes(event.target.value)}
        />
      </label>
      <p className="text-xs text-ink-muted">
        ده الإعداد العام الوحيد الموصول فعليًا بالكود حاليًا: بيتقرأ عند دخول المالك وبيحدد عمر جلسة البوابة.
        الحد الأدنى 5 دقائق والأقصى 12 ساعة (قيد في قاعدة البيانات).
      </p>
      <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
        حفظ
      </button>
      {message ? <div className="alert alert-success" role="status">{message}</div> : null}
      {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
    </div>
  );
}
