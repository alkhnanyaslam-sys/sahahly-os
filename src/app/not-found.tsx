import Link from "next/link";
import { Home, LayoutDashboard, SearchX } from "lucide-react";

export const metadata = {
  title: "الصفحة غير موجودة",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-12rem)] w-full max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
        <SearchX size={30} aria-hidden="true" />
      </span>
      <p dir="ltr" lang="en" className="font-latin mt-6 text-sm font-bold tracking-[0.3em] text-sky-600">
        404
      </p>
      <h1 className="mt-2 text-2xl font-bold text-ink sm:text-3xl">
        الصفحة التي تبحث عنها غير موجودة
      </h1>
      <p className="mt-3 max-w-md text-sm leading-7 text-ink-soft">
        قد يكون الرابط قديمًا أو به خطأ في الكتابة. ارجع إلى الصفحة الرئيسية، أو افتح لوحة
        التحكم إذا كنت مسجلًا للدخول.
      </p>
      <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
        <Link href="/" className="btn-primary w-full px-6 py-3 sm:w-auto">
          <Home size={16} aria-hidden="true" />
          الصفحة الرئيسية
        </Link>
        <Link href="/dashboard" className="btn-secondary w-full px-6 py-3 sm:w-auto">
          <LayoutDashboard size={16} aria-hidden="true" />
          لوحة التحكم
        </Link>
      </div>
    </main>
  );
}
