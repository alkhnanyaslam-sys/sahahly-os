"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";

/**
 * حد خطأ قسم الطالب (تدقيق 22 ديسمبر 2026).
 *
 * أي خطأ أثناء عرض صفحة طالب — بما فيه فشل بوابة الكتب اللي بقى fail-closed
 * في `hiddenSourceBooks()` — بيظهر هنا بجملة عربية وزر إعادة محاولة (`reset`
 * بيعيد عرض الجزء اللي وقع من غير تحديث الصفحة كلها)، بدل شاشة خطأ خام.
 * التفاصيل التقنية مش بتتعرض للطالب؛ الـdigest بس لو موجود عشان الدعم يقدر
 * يطابقه مع اللوج.
 */
export default function StudentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-12rem)] w-full max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <span className="tile">
        <AlertTriangle size={20} aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-2xl font-bold text-ink">حصلت مشكلة وإحنا بنحمّل الصفحة</h1>
      <p className="mt-3 max-w-md text-sm leading-7 text-ink-soft">
        جرّب إعادة المحاولة، ولو المشكلة فضلت موجودة ارجع لصفحة الطالب الرئيسية أو كلّم
        المدرس. مذاكرتك ونتايجك محفوظة زي ما هي.
      </p>
      {error.digest ? (
        <p dir="ltr" className="font-latin mt-3 text-xs text-ink-muted">
          {error.digest}
        </p>
      ) : null}
      <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
        <button type="button" onClick={() => reset()} className="btn-primary w-full px-6 sm:w-auto">
          إعادة المحاولة
        </button>
        <Link href="/student" className="btn-secondary w-full px-6 sm:w-auto">
          صفحة الطالب
        </Link>
      </div>
    </main>
  );
}
