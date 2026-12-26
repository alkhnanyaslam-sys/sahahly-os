import DemoIcon from "@/components/dashboard/DemoIcon";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import { XPanel } from "@/components/dashboard/TeacherDemo";
import { toArabicDigits } from "@/lib/utils";
import JoinRequests, { type JoinRequestRow } from "@/components/dashboard/JoinRequests";

export const dynamic = "force-dynamic";
export const metadata = { title: "طلبات الانضمام" };

export default async function JoinRequestsPage() {
  const auth = await requirePermission("students.manage");
  const admin = createAdminClient();

  const { data } = await admin
    .from("enrollment_requests")
    .select("id, full_name, student_phone, parent_phone, grade, note, status, decision_note, created_at, group_id")
    .eq("teacher_id", auth.teacherId)
    .order("created_at", { ascending: false })
    .limit(100);

  const rows = (data ?? []) as JoinRequestRow[];

  return (
    <div className="space-y-5">
      <XPanel title={<><DemoIcon name="link" size={19} aria-hidden="true" /> الطلبات دي جاية من روابط المجموعات</>}>
        <p className="nz-card-sub" style={{ margin: ".4rem 0 .7rem" }}>
          الطالب فتح رابط مجموعتك وطلب الانضمام — اقبل فيدخل المجموعة على طول، أو ارفض.
        </p>
        <Link href="/dashboard/groups" className="nz-ghost-btn">
          <DemoIcon name="link" size={15} aria-hidden="true" /> شارك رابط مجموعة تانية
        </Link>
      </XPanel>

      <PageHeader
        icon="users"
        title="طلبات الانضمام"
        subtitle="طلاب طلبوا ينضموا لمجموعاتك — اقبل أو ارفض."
        actions={
          <span className="nz-pill2 violet">
            {toArabicDigits(rows.filter((r) => r.status === "pending").length)} طلبات معلقة
          </span>
        }
      />
      <JoinRequests initialRequests={rows} />
      <p className="text-sm" style={{ color: "var(--nz-muted)" }}>
        عند القبول الطالب بيظهر في قائمة الطلاب وعدد المجموعة بيزيد.
      </p>
    </div>
  );
}
