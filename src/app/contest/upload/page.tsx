import { publicMetadata } from "@/lib/seo";
import Link from "next/link";
import { requireParticipant } from "@/lib/contest/auth";
import UploadClient from "./upload-client";

export const dynamic = "force-dynamic";
export const metadata = publicMetadata({
  title: "ارفع ملفاتك",
  description: "ارفع مذكرتك أو ملخصك أو بنك أسئلتك لمسابقة نظملي للمراجعة.",
  path: "/contest/upload",
  ogTitle: "ارفع ملفاتك | مسابقة نظملي",
  index: false,
});

export default async function UploadPage() {
  const { contest, participant } = await requireParticipant();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="title">ارفع ملفاتك</h1>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          PDF أو صور. الملف بيترفع للتخزين مباشرة، والسيرفر بيقراه ويتحقق منه بعد كده.
          {" "}الحد اليومي {contest.uploads_per_day_max} ملفات.
        </p>
      </header>

      {!participant.whatsapp_verified_at ? (
        <div className="alert-warning flex-col gap-0">
          <p className="font-bold">أكّد رقم واتسابك الأول.</p>
          <p className="mt-1 leading-6">
            التحقق بيأكد إن الرقم بتاعك فعلًا. تقدر تكمله من{" "}
            <Link href="/contest/register" className="font-bold underline">
              صفحة بياناتك
            </Link>
            .
          </p>
        </div>
      ) : null}

      <UploadClient verified={Boolean(participant.whatsapp_verified_at)} />
    </div>
  );
}
