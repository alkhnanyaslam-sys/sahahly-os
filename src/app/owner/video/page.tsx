import type { Metadata } from "next";
import { requireSuperAdmin } from "@/lib/auth";
import VideoOwner from "@/components/video/VideoOwner";

export const metadata: Metadata = { title: "قسم الفيديو" };
export const dynamic = "force-dynamic";

export default async function OwnerVideoPage() {
  await requireSuperAdmin();
  return (
    <div className="space-y-5 p-4">
      <h1 className="text-xl font-bold">قسم الفيديو والمتابعة</h1>
      <VideoOwner />
    </div>
  );
}
