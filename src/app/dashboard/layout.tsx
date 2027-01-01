import type { ReactNode } from "react";
import Sidebar from "@/components/dashboard/Sidebar";
import TeacherTopbar from "@/components/dashboard/TeacherTopbar";
import { permissionsFor, requirePermission, type AppRole } from "@/lib/auth";
import SubscriptionBanner from "@/components/dashboard/SubscriptionBanner";
import TeacherChat from "@/components/dashboard/TeacherChat";
import WebNotificationToast from "@/components/notifications/WebNotificationToast";
import TeacherSectionTabs from "@/components/dashboard/TeacherSectionTabs";
import Footer from "@/components/Footer";
import { createAdminClient } from "@/lib/supabase/server";
import { currentMonthKey } from "@/lib/utils";
import UsageBeacon from "@/components/UsageBeacon";
import { livePriceSentence } from "@/lib/live-pricing";
import VideoUploadProvider from "@/components/video/VideoUploadProvider";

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
  if (assessmentIds.length > 0) {
    const { count: pendingApproval } = await admin
      .from("assessment_attempts")
      .select("id", { count: "exact", head: true })
      .in("assessment_id", assessmentIds)
      .eq("status", "submitted")
      .abortSignal(AbortSignal.timeout(4000));
    if (pendingApproval) badges["/dashboard/assessments"] = pendingApproval;
  }
  if (unpaid?.count) badges["/dashboard/payments"] = unpaid.count;
  if (joinRequests?.count) badges["/dashboard/join-requests"] = joinRequests.count;

  // غلاف المدرس (الديمو المعتمد): شريط جانبي كحلي كامل الارتفاع،
  // خلفية بيضاء دافئة، هيدر علوي نظيف، وتنقّل سفلي على الموبايل.
  return (
    <VideoUploadProvider>
    <div className="nz-teacher flex min-h-dvh flex-col lg:flex-row">
      <Sidebar
        userName={auth.name}
        roleLabel={ROLE_LABELS[auth.role]}
        permissions={permissions}
        badges={badges}
      />
      <main className="nz-main min-w-0 flex-1">
        <TeacherTopbar userName={auth.name} roleLabel={ROLE_LABELS[auth.role]} permissions={permissions} badges={badges} />
        {auth.readOnly ? (
          <SubscriptionBanner
            kind="teacher"
            name={auth.name}
            state={auth.trialEnded ? "فترة التجربة خلصت" : "الاشتراك انتهى"}
            sentence={await livePriceSentence("teacher")}
          />
        ) : null}
        <TeacherSectionTabs permissions={permissions} />
        {children}
        <Footer variant="compact" />
      </main>
      <TeacherChat />
      <WebNotificationToast role="teacher" />
      <UsageBeacon />
    </div>
    </VideoUploadProvider>
  );
}
