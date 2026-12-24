"use client";

import { useEffect, useState } from "react";

/**
 * بانر إعلان الديمو v10 حرفيًا (xAnnBanner + X.ann في index.html):
 * شيبس «ترحيب» و«الكل (طلاب + مدرسون)»، «أهلًا بيك في نظملي»،
 * نص الإعلان، وزر «✕ إخفاء» شغال وبيخفيه لباقي الجلسة
 * (في المرجع annDismissed داخل الجلسة).
 */
const DISMISS_KEY = "nazemly-welcome-banner-dismissed";

export default function WelcomeBanner() {
  const [visible, setVisible] = useState(true);
  const [toast, setToast] = useState(false);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") setVisible(false);
    } catch {
      // التخزين مقفول: البانر يفضل ظاهر وزر الإخفاء شغال للصفحة دي.
    }
  }, []);

  if (!visible) {
    return toast ? (
      <div
        role="status"
        className="fixed bottom-6 left-1/2 z-[95] -translate-x-1/2 rounded-full bg-[#0a2154] px-5 py-2.5 font-bold text-white shadow-raised"
      >
        اتخفى الإعلان في الجلسة دي
      </div>
    ) : null;
  }

  return (
    <div className="nz-banner nz-blue" role="status">
      <span className="nz-pill">ترحيب</span>
      <span className="nz-pill">الكل (طلاب + مدرسون)</span>
      <div style={{ flex: 1, minWidth: 200 }}>
        <b>أهلًا بيك في نظملي</b>
        <p>كل موادك مفتوحة تلقائيًا حسب صفك ونظامك وشعبتك — ابدأ من «النهاردة».</p>
      </div>
      <button
        type="button"
        className="nz-ghost-btn"
        aria-label="إخفاء الإعلان"
        onClick={() => {
          setVisible(false);
          setToast(true);
          window.setTimeout(() => setToast(false), 2600);
          try {
            window.sessionStorage.setItem(DISMISS_KEY, "1");
          } catch {
            // الإخفاء للصفحة الحالية على الأقل.
          }
        }}
      >
        ✕ إخفاء
      </button>
    </div>
  );
}
