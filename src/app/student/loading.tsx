import Skeleton, { SkeletonRows } from "@/components/Skeleton";

/** هيكل تحميل الطالب النابض: عنوان + بطاقة مهام + كروت، بلا وميض. */
export default function StudentLoading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="page-head">
        <div>
          <Skeleton height={28} width={192} />
          <Skeleton height={16} width={288} style={{ marginTop: ".5rem" }} />
        </div>
      </div>
      <section className="card">
        <SkeletonRows rows={3} />
      </section>
      <div className="grid g3 mt">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={140} radius={18} />
        ))}
      </div>
      <span className="sr-only">بيحمّل الصفحة…</span>
    </div>
  );
}
