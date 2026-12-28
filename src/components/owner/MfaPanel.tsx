"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * لوحة التحقق الإضافي (TOTP) لصاحب جلسة الإدارة.
 * اختياري: التسجيل بيبدأ هنا بس، وبعد توثيق العامل بيبقى الكود
 * مطلوبًا في كل دخول لبوابة الإدارة. إلغاؤه من هنا برضه.
 */
export default function MfaPanel() {
  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/owner/mfa", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? "load");
      setEnrolled(Boolean(body.enrolled));
      setFactorId(body.factors?.[0]?.id ?? null);
    } catch {
      setEnrolled(null);
      setError("مقدرناش نقرا حالة التحقق الإضافي دلوقتي.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(payload: Record<string, unknown>) {
    const res = await fetch("/api/owner/mfa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error ?? "حصل خطأ. جرّب تاني.");
    return body;
  }

  async function startEnroll() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = await post({ action: "enroll" });
      setPendingFactorId(body.factor_id);
      setQrCode(body.qr_code);
      setSecret(body.secret);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حصل خطأ. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!pendingFactorId) return;
    setBusy(true);
    setError(null);
    try {
      await post({ action: "verify", factor_id: pendingFactorId, code });
      setPendingFactorId(null);
      setQrCode(null);
      setSecret(null);
      setCode("");
      setNotice("اتفعّل التحقق الإضافي. من الدخول الجاي هيتطلب الكود بعد كلمة السر.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "الكود مش صح.");
    } finally {
      setBusy(false);
    }
  }

  async function unenroll() {
    if (!factorId) return;
    if (!window.confirm("تشيل التحقق الإضافي؟ الدخول هيبقى بكلمة السر بس.")) return;
    setBusy(true);
    setError(null);
    try {
      await post({ action: "unenroll", factor_id: factorId });
      setNotice("اتشال التحقق الإضافي.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "حصل خطأ. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="nz-x-card nz-x-mb" aria-label="التحقق الإضافي">
      <h3>التحقق الإضافي (TOTP)</h3>
      <p className="mt-1 text-sm nz-x-muted">
        اختياري ومش مفروض على حد: لو سجّلت تطبيق مصادقة هنا، هيتطلب كود
        منه بعد كلمة السر في كل دخول لبوابة الإدارة. لو ما سجّلتش، الدخول
        زي ما هو.
      </p>
      {error ? (
        <div role="alert" className="nz-x-alert warning mt-3">{error}</div>
      ) : null}
      {notice ? (
        <div role="status" className="nz-x-alert mt-3">{notice}</div>
      ) : null}

      {enrolled === null && !error ? (
        <p className="mt-3 text-sm nz-x-muted">بنقرا الحالة…</p>
      ) : null}

      {enrolled ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="nz-x-pill green">مفعّل لحسابك</span>
          <button type="button" className="nz-x-ghost" disabled={busy} onClick={unenroll}>
            إلغاء التحقق الإضافي
          </button>
        </div>
      ) : null}

      {enrolled === false && !pendingFactorId ? (
        <button type="button" className="nz-x-btn mt-3" disabled={busy} onClick={startEnroll}>
          تسجيل تطبيق مصادقة
        </button>
      ) : null}

      {pendingFactorId ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm">
            امسح الرمز بتطبيق مصادقة (Google Authenticator أو غيره)، وبعدين
            اكتب الكود اللي هيظهر عشان نتوثق منه:
          </p>
          {qrCode ? (
            // رمز QR بييجي من Supabase كصورة SVG مضمّنة لعامل التسجيل ده بس.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrCode} alt="رمز تسجيل تطبيق المصادقة" width={180} height={180} decoding="async" />
          ) : null}
          {secret ? (
            <p className="text-xs nz-x-muted">
              أو اكتب المفتاح يدويًا: <bdi dir="ltr" className="font-mono">{secret}</bdi>
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="nz-x-input"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              aria-label="كود التحقق"
            />
            <button type="button" className="nz-x-btn" disabled={busy || code.length !== 6} onClick={verify}>
              توثيق وتفعيل
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
