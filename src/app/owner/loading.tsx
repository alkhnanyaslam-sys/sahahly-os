export default function OwnerLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="nz-x-skeleton h-8 w-64 max-w-[70vw]" />
        <div className="nz-x-skeleton h-4 w-96 max-w-[85vw]" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="nz-x-card">
            <div className="nz-x-skeleton h-4 w-24" />
            <div className="nz-x-skeleton mt-2 h-8 w-20" />
            <div className="nz-x-skeleton mt-2 h-3.5 w-32" />
          </div>
        ))}
      </div>
      <div className="nz-x-card space-y-3 p-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="nz-x-skeleton h-11 w-full" />
        ))}
      </div>
      <span className="sr-only">بيحمّل الصفحة…</span>
    </div>
  );
}
