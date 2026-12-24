"use client";

import { TriangleAlert } from "lucide-react";

export default function OwnerError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-8 text-center" role="alert">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#fdeef1] text-[#b02a45] dark:bg-[#3a1622] dark:text-[#fda4af]">
        <TriangleAlert size={26} aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-xl font-extrabold text-ink">حصلت مشكلة في تحميل القسم</h1>
      <p className="mt-2 text-sm leading-7 text-ink-muted">
        البيانات ما اتغيرتش. جرّب تاني، ولو المشكلة فضلت موجودة راجع حالة قاعدة البيانات من المهام والعمليات.
      </p>
      <button type="button" onClick={reset} className="btn btn-primary mt-5">
        حاول تاني
      </button>
    </div>
  );
}
