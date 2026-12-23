import type { ReactNode } from "react";
import Sidebar from "@/components/dashboard/Sidebar";
import { permissionsFor, requirePermission, type AppRole } from "@/lib/auth";
import SubscriptionBanner from "@/components/dashboard/SubscriptionBanner";
import TeacherChat from "@/components/dashboard/TeacherChat";
import { createAdminClient } from "@/lib/supabase/server";
import { currentMonthKey } from "@/lib/utils";

const ROLE_LABELS: Record<AppRole, string> = {
  owner: "المدرس (صاحب الحساب)",
  admin: "مساعد - مدير",
  grader: "مساعد - مصحح",
  receptionist: "مساعد - استقبال",
};

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const auth = await requirePermission("dashboard.view");
  const permissions = [...permissionsFor(auth.role)];

  // عدّادات الشريط الجانبي: اللي مستني قرار من المدرس فعلًا، مش رقم للديكور.
  const admin = createAdminClient();
  const month = currentMonthKey();
  const [assessments, unpaid] = await Promise.all([
    admin.from("assessments").select("id").eq("teacher_id", auth.teacherId).limit(500).abortSignal(AbortSignal.timeout(4000)),
    admin
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", auth.teacherId)
      .eq("month", month)
      .in("status", ["unpaid", "partial"])
      .abortSignal(AbortSignal.timeout(4000)),
  ]);
  const assessmentIds = (assessments.data ?? []).map((row) => row.id);
  const { count: pendingGrading } =
    assessmentIds.length > 0
      ? await admin
          .from("submissions")
          .select("id", { count: "exact", head: true })
          .in("assessment_id", assessmentIds)
          .eq("status", "needs_review")
          .abortSignal(AbortSignal.timeout(4000))
      : { count: 0 };

  const badges: Record<string, number> = {};
  if (pendingGrading) badges["/dashboard/grading"] = pendingGrading;
  if (unpaid?.count) badges["/dashboard/students"] = unpaid.count;

  return (
    <div className="flex min-h-[calc(100vh-10rem)] flex-col bg-surface-muted">
      {auth.readOnly ? (
        <SubscriptionBanner
          kind="teacher"
          name={auth.name}
          state={auth.trialEnded ? "فترة التجربة خلصت" : "الاشتراك انتهى"}
        />
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <Sidebar
        userName={auth.name}
        roleLabel={ROLE_LABELS[auth.role]}
        permissions={permissions}
        badges={badges}
      />
        <main className="min-w-0 flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-page">{children}</div>
        </main>
      </div>
      <TeacherChat />
    </div>
  );
}
