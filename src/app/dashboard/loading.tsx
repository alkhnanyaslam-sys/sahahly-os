import Skeleton, { SkeletonRows } from "@/components/Skeleton";

export default function DashboardLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-3.5">
        <Skeleton height={48} width={48} radius={16} className="hidden sm:block" />
        <div className="space-y-2">
          <Skeleton height={28} width={224} />
          <Skeleton height={16} width={288} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="nz-tcard p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <Skeleton height={16} width={96} />
              <Skeleton height={40} width={40} radius={12} />
            </div>
            <Skeleton height={32} width={80} style={{ marginTop: ".75rem" }} />
            <Skeleton height={14} width={128} style={{ marginTop: ".75rem" }} />
          </div>
        ))}
      </div>
      <div className="nz-tcard overflow-hidden">
        <div className="flex items-center gap-3 border-b border-[light-dark(#e2e8f4,#263453)] px-4 py-3.5 sm:px-5">
          <Skeleton height={32} width={32} radius={10} />
          <Skeleton height={20} width={160} />
        </div>
        <div className="p-4 sm:p-5">
          <SkeletonRows rows={5} />
        </div>
      </div>
      <span className="sr-only">بيحمّل الصفحة…</span>
    </div>
  );
}
