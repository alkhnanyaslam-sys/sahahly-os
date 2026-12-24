import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * شريط الفلاتر الموحّد: نفس الحدّ، نفس الحشو، نفس الشبكة في كل صفحة فيها بحث أو تصفية.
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
      className={cn(
        "grid gap-3 border-b border-line bg-surface-raised px-4 py-3.5 sm:px-5",
        columns === 4 ? "md:grid-cols-4" : "md:grid-cols-3",
        className
      )}
    >
      {children}
    </div>
  );
}
