/**
 * هيكل تحميل قسم الطالب (تدقيق 22 ديسمبر 2026).
 *
 * قبل الملف ده، صفحات الطالب كانت بتفضل فاضية تمامًا لحد ما البيانات توصل —
 * الطالب مش عارف الصفحة بتحمّل ولا وقعت. نفس نمط `dashboard/loading.tsx`
 * وكلاس `skeleton` الموجود في globals.css، من غير أي مكوّن جديد.
 */
export default function StudentLoading() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="skeleton h-7 w-56" />
        <div className="skeleton h-4 w-full max-w-72" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card p-5">
            <div className="flex items-center justify-between">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-10 w-10 rounded-lg" />
            </div>
            <div className="skeleton mt-4 h-8 w-20" />
          </div>
        ))}
      </div>
      <div className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <div className="skeleton h-5 w-40" />
        </div>
        <div className="space-y-3 p-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-10 w-full" />
          ))}
        </div>
      </div>
      <span className="sr-only">بيحمّل الصفحة…</span>
    </div>
  );
}
