import type { ReactNode } from "react";

/**
 * قالب أقسام المالك: يعيد التركيب مع كل تنقّل داخلي فيشغّل أنيميشن
 * دخول الديمو (.fade-in: rise .35s) على جسم كل قسم من الـ19،
 * زي تبديل الشاشات في الديمو بالظبط.
 */
export default function OwnerTemplate({ children }: { children: ReactNode }) {
  return <div className="nz-fade-in">{children}</div>;
}
