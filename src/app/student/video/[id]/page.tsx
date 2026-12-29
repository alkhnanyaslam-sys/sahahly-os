import type { Metadata } from "next";
import { requireStudent } from "@/lib/student-auth";
import VideoStudent from "@/components/video/VideoStudent";

export const metadata: Metadata = { title: "مشاهدة محاضرة" };
export const dynamic = "force-dynamic";

export default async function StudentVideoLecturePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStudent();
  const { id } = await params;
  return (
    <div className="space-y-5 p-4">
      <h1 className="text-xl font-bold">مشاهدة المحاضرة</h1>
      <VideoStudent focusId={id} />
    </div>
  );
}
