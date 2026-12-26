"use client";
import { DemoIcon } from "@/components/DemoIcon";


export default function PrintButton({ label = "اطبع أو احفظ PDF" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn-secondary px-5 py-2.5">
      <DemoIcon name="printer" size={16} />
      {label}
    </button>
  );
}
