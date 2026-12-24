"use client";

import { useEffect } from "react";

/**
 * إعلان إغلاق التسجيل من إعدادات المنصة. الفرض الحقيقي خادمي في
 * مسارات التسجيل؛ ده بس بيخلي الحالة واضحة قبل ما المستخدم يملأ النموذج.
 */
export default function RegistrationClosedBanner({
  closed,
  onClosedChange,
}: {
  closed: boolean;
  onClosedChange: (closed: boolean) => void;
}) {
  useEffect(() => {
    let cancelled = false;
    fetch("/api/platform/status")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { registrationEnabled?: boolean } | null) => {
        if (!cancelled && data?.registrationEnabled === false) {
          onClosedChange(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!closed) return null;
  return (
    <div className="warn-strip" style={{ marginBottom: ".95rem" }} role="alert">
      التسجيل مقفول مؤقتًا دلوقتي. لو عندك حساب ادخل بيه عادي، ولو محتاج
      تفعيل أو مساعدة كلّمنا على واتساب.
    </div>
  );
}
