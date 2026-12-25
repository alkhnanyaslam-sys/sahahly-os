import type { ReactNode } from "react";

/**
 * قالب أقسام المدرس: يعيد التركيب مع كل تنقّل داخلي فيشغّل أنيميشن
 * دخول الديمو (.fade-in) على جسم كل قسم، زي تبديل الشاشات في الديمو.
 */
export default function DashboardTemplate({ children }: { children: ReactNode }) {
  return <div className="nz-fade-in">{children}</div>;
}
