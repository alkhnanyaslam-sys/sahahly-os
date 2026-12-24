import Link from "next/link";
import { Bell } from "lucide-react";
import { unreadCountForStudent } from "@/lib/notifications";

/** جرس الإشعارات: العدّاد من الاستعلام المفلتر، فلا يظهر عدد لغير صاحبه. */
export default async function StudentBell({ userId }: { userId: string }) {
  const unread = await unreadCountForStudent(userId);
  return (
    <Link
      href="/student/notifications"
      aria-label={unread > 0 ? `عندك ${unread} إشعار جديد` : "الإشعارات"}
      className="relative flex min-h-11 min-w-11 items-center justify-center rounded-control border border-line bg-surface text-ink-soft hover:bg-surface-muted"
    >
      <Bell size={18} aria-hidden="true" />
      {unread > 0 ? (
        <span className="absolute -top-1 -left-1 flex min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white" style={{ backgroundColor: "#0aa88f" }}>
          {unread}
        </span>
      ) : null}
    </Link>
  );
}
