import Link from "next/link";
import { unreadCountForStudent } from "@/lib/notifications";
import DemoIcon from "@/components/student/DemoIcon";

/** زر إشعارات الهيدر زي الديمو: icon-btn + نقطة وردية عند وجود جديد. */
export default async function StudentBell({ userId }: { userId: string }) {
  const unread = await unreadCountForStudent(userId);
  return (
    <Link
      href="/student/notifications"
      aria-label={unread > 0 ? `عندك ${unread} إشعار جديد` : "الإشعارات"}
      title="الإشعارات"
      className="icon-btn"
    >
      <DemoIcon name="bell" />
      {unread > 0 ? <span className="dot" aria-hidden="true" /> : null}
    </Link>
  );
}
