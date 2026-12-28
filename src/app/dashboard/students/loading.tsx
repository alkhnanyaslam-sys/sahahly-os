import Skeleton, { SkeletonRows } from "@/components/Skeleton";

/** هيكل تحميل قائمة طلاب المدرس: عنوان + بحث + صفوف، بنبض هادي. */
export default function DashboardStudentsLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <Skeleton height={28} width={220} />
        <Skeleton height={16} width={320} />
      </div>
      <Skeleton height={46} radius={14} />
      <div className="nz-tcard p-4 sm:p-5">
        <SkeletonRows rows={6} />
      </div>
      <span className="sr-only">بيحمّل قائمة الطلاب…</span>
    </div>
  );
}
