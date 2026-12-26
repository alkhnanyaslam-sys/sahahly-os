"use client";
import DemoIcon from "@/components/owner/DemoIcon";


export default function OwnerError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="nz-x-card mx-auto mt-10 max-w-lg p-8 text-center" role="alert">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl nz-x-bg-rose-soft nz-x-rose">
        <DemoIcon name="help" size={26} />
      </span>
      <h1 className="mt-4 text-xl font-extrabold nz-x-ink">حصلت مشكلة في تحميل القسم</h1>
      <p className="mt-2 text-sm leading-7 nz-x-muted">
        البيانات ما اتغيرتش. جرّب تاني، ولو المشكلة فضلت موجودة راجع حالة قاعدة البيانات من المهام والعمليات.
      </p>
      <button type="button" onClick={reset} className="nz-x-btn mt-5">
        حاول تاني
      </button>
    </div>
  );
}
