import Link from "next/link";
import { requireParticipant } from "@/lib/contest/auth";
import UploadClient from "./upload-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "ارفع ملفاتك" };

export default async function UploadPage() {
  const { contest, participant } = await requireParticipant();

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold">ارفع ملفاتك</h1>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          PDF أو صور. الملف بيترفع للتخزين مباشرة، والسيرفر بيقراه ويتحقق منه بعد كده.
          {" "}الحد اليومي {contest.uploads_per_day_max} ملفات.
        </p>
      </header>

      {!participant.whatsapp_verified_at ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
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
