import Link from "next/link";
import { ArrowLeft, ClipboardList, MessageSquareText, QrCode, Wallet } from "lucide-react";
import { IconTile, type TeacherTone } from "@/components/dashboard/TeacherUI";

const ACTIONS: { href: string; label: string; hint: string; icon: typeof QrCode; tone: TeacherTone }[] = [
  { href: "/dashboard/attendance", label: "سجّل الحضور", hint: "مسح QR أو كود يدوي", icon: QrCode, tone: "teal" },
  { href: "/dashboard/assessments", label: "واجب أو امتحان جديد", hint: "إنشاء ومتابعة التسليم", icon: ClipboardList, tone: "blue" },
  { href: "/dashboard/students", label: "سجّل دفعة", hint: "اشتراك الشهر للطالب", icon: Wallet, tone: "violet" },
  { href: "/dashboard/reports", label: "تقارير أولياء الأمور", hint: "إرسال من واتسابك واحدًا تلو الآخر", icon: MessageSquareText, tone: "amber" },
];

/** إجراءات اليوم بضغطة: بلاطات ملوّنة كالديمو، كل واحدة رابط حقيقي. */
export default function QuickActions() {
  return (
    <section aria-label="إجراءات سريعة">
      <h2 className="text-[0.9375rem] font-extrabold text-ink">إجراءات سريعة</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-4">
        {ACTIONS.map((action) => (
          <Link
            key={action.label}
            href={action.href}
            className="card card-hover group flex items-center gap-3 px-4 py-3.5"
          >
            <IconTile icon={action.icon} tone={action.tone} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-extrabold text-ink">{action.label}</span>
              <span className="block truncate text-xs text-ink-muted">{action.hint}</span>
            </span>
            <ArrowLeft size={16} aria-hidden="true" className="shrink-0 text-ink-muted transition-transform group-hover:-translate-x-0.5" />
          </Link>
        ))}
      </div>
    </section>
  );
}
