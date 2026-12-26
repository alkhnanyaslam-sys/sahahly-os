"use client";


import DemoIcon from "@/components/dashboard/DemoIcon";
export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="nz-tcard mx-auto mt-10 max-w-lg p-8 text-center" role="alert">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#fdeef1] text-[#b02a45] dark:bg-[#3a1622] dark:text-[#fda4af]">
        <DemoIcon name="alert" size={26} aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-xl font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">حصلت مشكلة في تحميل القسم</h1>
      <p className="mt-2 text-sm leading-7 text-[light-dark(#5d6d8c,#a9b8d2)]">
        البيانات ما اتغيرتش. جرّب تاني، ولو المشكلة فضلت موجودة كلّم دعم المنصة من الإعدادات.
      </p>
      <button type="button" onClick={reset} className="nz-btn nz-sm mt-5">
        حاول تاني
      </button>
    </div>
  );
}
