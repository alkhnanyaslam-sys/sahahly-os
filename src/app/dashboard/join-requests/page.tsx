import { UserPlus } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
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
      <PageHeader
        icon={UserPlus}
        tone="teal"
        title="طلبات الانضمام"
        subtitle="الطلاب اللي بعتوا من لينك المجموعة. القبول بيعمل صف طالب بكود، والرفض محتاج سبب."
      />
      <JoinRequests initialRequests={rows} />
    </div>
  );
}
