export default function DashboardLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-3.5">
        <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] hidden size-12 rounded-[16px] sm:block" />
        <div className="space-y-2">
          <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-7 w-56 max-w-[70vw]" />
          <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-4 w-72 max-w-[80vw]" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="nz-tcard p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-4 w-24" />
              <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] size-10 rounded-[12px]" />
            </div>
            <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] mt-3 h-8 w-20" />
            <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] mt-3 h-3.5 w-32" />
          </div>
        ))}
      </div>
      <div className="nz-tcard overflow-hidden">
        <div className="flex items-center gap-3 border-b border-[light-dark(#e2e8f4,#263453)] px-4 py-3.5 sm:px-5">
          <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] size-8 rounded-[0.625rem]" />
          <div className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-5 w-40" />
        </div>
        <div className="space-y-3 p-4 sm:p-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="animate-pulse rounded-lg bg-[light-dark(#edf1f8,#1b2947)] h-11 w-full" />
          ))}
        </div>
      </div>
      <span className="sr-only">بيحمّل الصفحة…</span>
    </div>
  );
}
