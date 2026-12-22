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
      <h2 className="eyebrow">إجراءات سريعة</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.label}
              href={action.href}
              className="card card-hover flex items-center gap-2.5 px-4 py-3 text-sm font-semibold text-ink"
            >
              <span className="tile">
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
