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
          background: "#fbfaf7",
          color: "#0c1a36",
          fontFamily: "'IBM Plex Sans Arabic', Rubik, Arial, sans-serif",
          textAlign: "center",
        }}
      >
        <div style={{ maxWidth: "520px" }}>
          <p style={{ margin: 0, fontSize: "13px", fontWeight: 700, letterSpacing: "0.3em", color: "#2563eb" }}>
            500
          </p>
          <h1 style={{ margin: "12px 0 0", fontSize: "24px", fontWeight: 700 }}>
            حدث خطأ غير متوقع
          </h1>
          <p style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.9, color: "#334155" }}>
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
              borderRadius: "12px",
              border: "none",
              background: "#2563eb",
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
