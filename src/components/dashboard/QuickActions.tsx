import Link from "next/link";
import { MessageSquareText, QrCode, UserCheck, Wallet } from "lucide-react";

const ACTIONS = [
  { href: "/dashboard/attendance", label: "امسح كود", icon: QrCode },
  { href: "/dashboard/attendance", label: "سجّل حضور", icon: UserCheck },
  { href: "/dashboard/students", label: "سجّل دفعة", icon: Wallet },
  { href: "/dashboard/reports", label: "أرسل تقارير", icon: MessageSquareText },
];

/** آخر ما يفعله المدرس كل يوم، كل واحد بضغطة. */
export default function QuickActions() {
  return (
    <section aria-label="إجراءات سريعة">
      <h2 className="text-sm font-semibold text-ink-muted">إجراءات سريعة</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.label}
              href={action.href}
              className="flex items-center gap-2.5 rounded-card border border-line bg-white px-4 py-3 text-sm font-semibold text-ink transition-colors hover:border-sky-300 hover:bg-sky-50/60"
            >
              <span className="flex size-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                <Icon size={17} aria-hidden="true" />
              </span>
              {action.label}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
