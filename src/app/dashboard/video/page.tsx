import type { Metadata } from "next";
import { requireAuth } from "@/lib/auth";
import PageHeader from "@/components/dashboard/PageHeader";
import VideoTeacher from "@/components/video/VideoTeacher";

export const metadata: Metadata = { title: "محاضرات الفيديو" };
export const dynamic = "force-dynamic";

export default async function TeacherVideoPage() {
  await requireAuth();
  return (
    <div className="space-y-5">
      <PageHeader
        icon="play"
        title="محاضرات الفيديو والمتابعة"
        subtitle="محاضرة لمجموعة واحدة، مرتا مشاهدة لكل طالب، واجب وامتحان إلكتروني وتحليل مشاهدة."
      />
      <VideoTeacher />
    </div>
  );
}
