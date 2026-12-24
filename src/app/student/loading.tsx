/**
 * هيكل تحميل قسم الطالب (تدقيق 22 ديسمبر 2026).
 *
 * قبل الملف ده، صفحات الطالب كانت بتفضل فاضية تمامًا لحد ما البيانات توصل —
 * الطالب مش عارف الصفحة بتحمّل ولا وقعت. نفس نمط `dashboard/loading.tsx`
 * وكلاس `skeleton` الموجود في globals.css، من غير أي مكوّن جديد.
 */
export default function StudentLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12" aria-busy="true" aria-live="polite">
      <div className="space-y-2 border-b border-line pb-4">
        <div className="skeleton h-7 w-48 max-w-full" />
        <div className="skeleton h-4 w-72 max-w-full" />
      </div>
      <div className="skeleton h-64 w-full sm:h-72" />
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="skeleton h-[5.5rem] w-full" />
        ))}
      </div>
      <div className="card space-y-3 p-4 sm:p-5">
        <div className="skeleton h-5 w-40 max-w-full" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-11 w-full" />
        ))}
      </div>
      <span className="sr-only">بيحمّل الصفحة…</span>
    </div>
  );
}
