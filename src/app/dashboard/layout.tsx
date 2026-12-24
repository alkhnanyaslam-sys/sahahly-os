import type { ReactNode } from "react";
import Sidebar from "@/components/dashboard/Sidebar";
import TeacherTopbar from "@/components/dashboard/TeacherTopbar";
import { permissionsFor, requirePermission, type AppRole } from "@/lib/auth";
import SubscriptionBanner from "@/components/dashboard/SubscriptionBanner";
import TeacherChat from "@/components/dashboard/TeacherChat";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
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

  // بوابة كود Google للمدرس: الدخول بـGoogle ما بيفتحش اللوحة قبل
  // تأكيد كود البريد (app_metadata.google_pending).
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (
      (user?.app_metadata as Record<string, unknown> | undefined)?.google_pending
    ) {
      redirect("/teacher/auth/callback");
    }
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    // فشل قراءة الجلسة ما يقفلش اللوحة على مدرس داخل فعلًا.
  }
  const permissions = [...permissionsFor(auth.role)];

  // عدّادات الشريط الجانبي: اللي مستني قرار من المدرس فعلًا، مش رقم للديكور.
  const admin = createAdminClient();
  const month = currentMonthKey();
  const [assessments, unpaid, joinRequests] = await Promise.all([
    admin.from("assessments").select("id").eq("teacher_id", auth.teacherId).limit(500).abortSignal(AbortSignal.timeout(4000)),
    admin
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", auth.teacherId)
      .eq("month", month)
      .in("status", ["unpaid", "partial"])
      .abortSignal(AbortSignal.timeout(4000)),
    admin
      .from("enrollment_requests")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", auth.teacherId)
      .eq("status", "pending")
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
  if (unpaid?.count) badges["/dashboard/payments"] = unpaid.count;
  if (joinRequests?.count) badges["/dashboard/join-requests"] = joinRequests.count;

  // غلاف المدرس (الديمو المعتمد): شريط جانبي كحلي كامل الارتفاع،
  // خلفية بيضاء دافئة، هيدر علوي نظيف، وتنقّل سفلي على الموبايل.
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--background)] lg:flex-row">
      <Sidebar
        userName={auth.name}
        roleLabel={ROLE_LABELS[auth.role]}
        permissions={permissions}
        badges={badges}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TeacherTopbar userName={auth.name} roleLabel={ROLE_LABELS[auth.role]} permissions={permissions} badges={badges} />
        {auth.readOnly ? (
          <SubscriptionBanner
            kind="teacher"
            name={auth.name}
            state={auth.trialEnded ? "فترة التجربة خلصت" : "الاشتراك انتهى"}
          />
        ) : null}
        <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-16 lg:pt-7">
          <div className="mx-auto w-full max-w-[88rem]">{children}</div>
        </main>
      </div>
      <TeacherChat />
    </div>
  );
}
