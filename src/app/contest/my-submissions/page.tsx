import Link from "next/link";
import { requireParticipant } from "@/lib/contest/auth";
import { contestDb } from "@/lib/contest/db";
import { CONTEST_STATUS_LABELS, displayStatus } from "@/lib/contest/config";
import type { LedgerRow, UploadRow } from "@/lib/contest/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "ملفاتي" };

export default async function MySubmissionsPage() {
  const { contest, participant } = await requireParticipant();
  const db = contestDb();

  const [uploadsResult, ledgerResult] = await Promise.all([
    db
      .from<UploadRow>("contest_uploads")
      .select("*")
      .eq("participant_id", participant.id)
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from<Pick<LedgerRow, "upload_id" | "points">>("contest_points_ledger")
      .select("upload_id, points")
      .eq("participant_id", participant.id),
  ]);

  const uploads = uploadsResult.data ?? [];
  const pointsByUpload = new Map<string, number>();
  for (const row of ledgerResult.data ?? []) {
    if (!row.upload_id) continue;
    pointsByUpload.set(row.upload_id, (pointsByUpload.get(row.upload_id) ?? 0) + row.points);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">ملفاتي</h1>
          <p className="mt-2 text-sm text-slate-600">
            {uploads.length === 0
              ? "لسه ما رفعتش حاجة."
              : `${uploads.length} ملفًا في ${contest.title}.`}
          </p>
        </div>
        <Link href="/contest/upload" className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white">
          ارفع ملف جديد
        </Link>
      </header>

      {uploads.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-sm leading-7 text-slate-600">
            ابدأ بمذكرة أو ملخص درست منه فعلًا. الملف المقبول بيديك نقاطًا، والمكرر بيترفض بلا نقاط.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {uploads.map((upload) => {
            const status = displayStatus(upload.processing_status, upload.review_status);
            const meta = CONTEST_STATUS_LABELS[status];
            const points = pointsByUpload.get(upload.id) ?? 0;
            return (
              <li key={upload.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-bold">{upload.original_filename}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      meta.tone === "success"
                        ? "bg-emerald-100 text-emerald-800"
                        : meta.tone === "danger"
                          ? "bg-rose-100 text-rose-800"
                          : meta.tone === "warning"
                            ? "bg-amber-100 text-amber-800"
                            : meta.tone === "progress"
                              ? "bg-sky-100 text-sky-800"
                              : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {meta.label}
                  </span>
                  {points > 0 ? (
                    <span className="ms-auto text-sm font-extrabold text-sky-700">{points} نقطة</span>
                  ) : null}
                </div>

                {upload.detected_subject ? (
                  <p className="mt-2 text-xs text-slate-500">
                    {upload.detected_subject}
                    {upload.detected_chapter ? ` · ${upload.detected_chapter}` : ""}
                    {upload.detected_lesson ? ` · ${upload.detected_lesson}` : ""}
                  </p>
                ) : null}

                {upload.review_status === "rejected" && upload.rejection_reason ? (
                  <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs leading-6 text-rose-800">
                    سبب الرفض: {upload.rejection_reason}
                  </p>
                ) : null}

                {upload.review_status === "duplicate" ? (
                  <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-800">
                    الملف ده مكرر لمحتوى موجود. النقاط بتتحسب للملف الأصلي فقط.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
