import type { CSSProperties } from "react";

/**
 * هيكل تحميل نابض موحّد (عينة المرحلة 1): نبض هادي بلا وميض،
 * ويتوقف مع prefers-reduced-motion من CSS العام (.nz-skeleton).
 */
export default function Skeleton({
  height = 16,
  width = "100%",
  radius = 12,
  style,
  className = "",
}: {
  height?: number | string;
  width?: number | string;
  radius?: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`nz-skeleton ${className}`}
      style={{ height, width, maxWidth: "100%", borderRadius: radius, ...style }}
    />
  );
}

/** صفوف قائمة (طلاب/نتائج) بهيكل تحميل. */
export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div style={{ display: "grid", gap: ".75rem" }}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: ".8rem" }}>
          <Skeleton height={40} width={40} radius={12} />
          <div style={{ flex: 1, display: "grid", gap: ".45rem" }}>
            <Skeleton height={14} width="55%" />
            <Skeleton height={12} width="35%" />
          </div>
          <Skeleton height={26} width={64} radius={999} />
        </div>
      ))}
    </div>
  );
}
