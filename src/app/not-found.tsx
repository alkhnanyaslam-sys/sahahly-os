import Link from "next/link";
import { DemoIcon } from "@/components/DemoIcon";
import { publicMetadata } from "@/lib/seo";

export const metadata = publicMetadata({
  title: "الصفحة مش موجودة",
  description: "الصفحة اللي بتدور عليها مش موجودة على نظملي.",
  index: false,
});

export default function NotFound() {
  return (
    <main className="entry-hero mx-auto flex min-h-[calc(100vh-12rem)] w-full max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <span className="icon-tile !size-16 !rounded-panel">
        <DemoIcon name="search" size={30} />
      </span>
      <p dir="ltr" lang="en" className="font-latin mt-6 text-sm font-bold tracking-[0.3em] text-primary">
        404
      </p>
      <h1 className="mt-2 text-2xl font-bold text-ink sm:text-3xl">
        الصفحة اللي بتدور عليها مش موجودة
      </h1>
      <p className="mt-3 max-w-md text-sm leading-7 text-ink-soft">
        ممكن الرابط يكون قديم أو فيه غلطة في الكتابة. ارجع للصفحة الرئيسية، أو افتح لوحة
        التحكم لو مسجّل دخول.
      </p>
      <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
        <Link href="/" className="btn-primary w-full px-6 py-3 sm:w-auto">
          <DemoIcon name="home" size={16} />
          الصفحة الرئيسية
        </Link>
        <Link href="/dashboard" className="btn-secondary w-full px-6 py-3 sm:w-auto">
          <DemoIcon name="layers" size={16} />
          لوحة التحكم
        </Link>
      </div>
    </main>
  );
}
