import Skeleton from "@/components/Skeleton";

/** هيكل تحميل بنك الأسئلة: كروت مواد بهيكل نابض بدل فراغ. */
export default function StudentBankLoading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="page-head">
        <div>
          <Skeleton height={28} width={210} />
          <Skeleton height={16} width={300} style={{ marginTop: ".5rem" }} />
        </div>
      </div>
      <div className="grid g3 mt">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} height={132} radius={18} />
        ))}
      </div>
      <span className="sr-only">بيحمّل موادك…</span>
    </div>
  );
}
