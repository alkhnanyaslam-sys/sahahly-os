/** حالة تحميل الطالب بشكل الديمو: بطاقة empty بنبض، بلا هيكل غريب عن الهوية. */
export default function StudentLoading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="page-head">
        <div>
          <div className="skeleton" style={{ height: 28, width: 192, maxWidth: "100%" }} />
          <div className="skeleton" style={{ height: 16, width: 288, maxWidth: "100%", marginTop: ".5rem" }} />
        </div>
      </div>
      <section className="card">
        <div className="empty">
          <span className="eic" aria-hidden="true">⏳</span>
          بيحمّل الصفحة…
        </div>
      </section>
      <div className="grid g3 mt">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton" style={{ height: 140 }} />
        ))}
      </div>
      <span className="sr-only">بيحمّل الصفحة…</span>
    </div>
  );
}
