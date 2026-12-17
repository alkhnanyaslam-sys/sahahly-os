"use client";

import { Printer } from "lucide-react";

export default function PrintButton({ label = "اطبع أو احفظ PDF" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn-secondary px-5 py-2.5">
      <Printer size={16} aria-hidden="true" />
      {label}
    </button>
  );
}
