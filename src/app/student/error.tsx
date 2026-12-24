"use client";

import Link from "next/link";
import DemoIcon from "@/components/student/DemoIcon";

/** حد خطأ الطالب بشكل الديمو: card + empty + أزرار btn/btn line. */
export default function StudentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="card" style={{ maxWidth: 560, margin: "2rem auto" }}>
      <div className="empty">
        <span className="eic" aria-hidden="true">
          <DemoIcon name="target" />
        </span>
        <h1 style={{ fontSize: "1.35rem", fontWeight: 800, color: "var(--d-ink)" }}>
          حصلت مشكلة وإحنا بنحمّل الصفحة
        </h1>
        <p className="small" style={{ marginTop: ".5rem" }}>
          جرّب إعادة المحاولة، ولو المشكلة فضلت موجودة ارجع لصفحة الطالب الرئيسية أو كلّم
          المدرس. مذاكرتك ونتايجك محفوظة زي ما هي.
        </p>
        {error.digest ? (
          <p dir="ltr" className="tiny muted" style={{ marginTop: ".5rem" }}>
            {error.digest}
          </p>
        ) : null}
        <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", justifyContent: "center", marginTop: "1.1rem" }}>
          <button type="button" onClick={() => reset()} className="btn">
            إعادة المحاولة
          </button>
          <Link href="/student/today" className="btn line" style={{ textDecoration: "none" }}>
            صفحة الطالب
          </Link>
        </div>
      </div>
    </section>
  );
}
