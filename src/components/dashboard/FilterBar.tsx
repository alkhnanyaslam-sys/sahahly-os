import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * شريط فلاتر الديمو: سطح nz-line2 الناعم وحد سفلي nz-line،
 * نفس الشبكة في كل صفحة بحث/تصفية عند المدرس.
 */
export default function FilterBar({
  children,
  columns = 4,
  className,
}: {
  children: ReactNode;
  columns?: 3 | 4;
  className?: string;
}) {
  return (
    <div
      className={cn("grid gap-3 px-4 py-3.5 sm:px-5", columns === 4 ? "md:grid-cols-4" : "md:grid-cols-3", className)}
      style={{
        background: "light-dark(#f5f8fd,#101b31)",
        borderBottom: "1px solid light-dark(#edf1f8,#1b2947)",
      }}
    >
      {children}
    </div>
  );
}
