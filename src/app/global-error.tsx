"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          background: "#f4f7fb",
          color: "#0f172a",
          fontFamily: "Cairo, Tajawal, Arial, sans-serif",
          textAlign: "center",
        }}
      >
        <div style={{ maxWidth: "520px" }}>
          <p style={{ margin: 0, fontSize: "13px", fontWeight: 700, letterSpacing: "0.3em", color: "#0284c7" }}>
            500
          </p>
          <h1 style={{ margin: "12px 0 0", fontSize: "24px", fontWeight: 700 }}>
            حدث خطأ غير متوقع
          </h1>
          <p style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.9, color: "#52647c" }}>
            تعذّر عرض هذه الصفحة. جرّب إعادة المحاولة، وإذا تكرر الخطأ أعد تحميل الصفحة أو
            تواصل مع الدعم.
          </p>
          {error.digest ? (
            <p dir="ltr" style={{ margin: "10px 0 0", fontSize: "12px", color: "#8a9ab0" }}>
              {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => reset()}
            style={{
              marginTop: "22px",
              padding: "11px 22px",
              borderRadius: "10px",
              border: "none",
              background: "#0284c7",
              color: "#ffffff",
              fontSize: "15px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            إعادة المحاولة
          </button>
        </div>
      </body>
    </html>
  );
}
