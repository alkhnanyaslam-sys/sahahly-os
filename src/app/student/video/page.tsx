import type { Metadata } from "next";
import { requireStudent } from "@/lib/student-auth";
import VideoStudent from "@/components/video/VideoStudent";

export const metadata: Metadata = { title: "محاضرات الفيديو" };
export const dynamic = "force-dynamic";

export default async function StudentVideoPage() {
  await requireStudent();
  return (
    <div className="space-y-5 p-4">
      <h1 className="text-xl font-bold">محاضرات الفيديو</h1>
      <p>محاضرات مجموعتك. عندك مرتا مشاهدة لكل محاضرة، والخروج من المشاهدة بيستهلك مرة.</p>
      <VideoStudent />
    </div>
  );
}
