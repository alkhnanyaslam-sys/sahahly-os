import { publicMetadata } from "@/lib/seo";
import Link from "next/link";
import { requireParticipant } from "@/lib/contest/auth";
import { contestDb } from "@/lib/contest/db";
import { CONTEST_STATUS_LABELS, displayStatus } from "@/lib/contest/config";
import type { LedgerRow, UploadRow } from "@/lib/contest/types";

export const dynamic = "force-dynamic";
export const metadata = publicMetadata({
  title: "ملفاتي",
  description: "ملفاتك المرفوعة لمسابقة نظملي وحالة مراجعتها ونقاطها.",
  path: "/contest/my-submissions",
  ogTitle: "ملفاتي | مسابقة نظملي",
  index: false,
});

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
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="title">ملفاتي</h1>
          <p className="mt-2 text-sm text-ink-soft">
            {uploads.length === 0
              ? "لسه ما رفعتش حاجة."
              : `${uploads.length} ملفًا في ${contest.title}.`}
          </p>
        </div>
        <Link href="/contest/upload" className="btn-primary">
          ارفع ملف جديد
        </Link>
      </header>

      {uploads.length === 0 ? (
        <div className="empty-state">
          <p className="text-sm leading-7 text-ink-soft">
            ابدأ بمذكرة أو ملخص درست منه فعلًا. الملف المقبول بيديك نقاطًا، والمكرر بيترفض بلا نقاط.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {uploads.map((upload) => {
            const status = displayStatus(upload.processing_status, upload.review_status);
            const meta = CONTEST_STATUS_LABELS[status];
            const points = pointsByUpload.get(upload.id) ?? 0;
            return (
              <li key={upload.id} className="py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-bold">{upload.original_filename}</span>
                  <span
                    className={`badge ${
                      meta.tone === "success"
                        ? "bg-success-50 text-success-700"
                        : meta.tone === "danger"
                          ? "bg-danger-50 text-danger-700"
                          : meta.tone === "warning"
                            ? "bg-warning-50 text-warning-700"
                            : meta.tone === "progress"
                              ? "bg-brand-soft dark:bg-blue-950 text-blue-800 dark:text-blue-200"
                              : "bg-surface-muted text-ink-soft"
                    }`}
                  >
                    {meta.label}
                  </span>
                  {points > 0 ? (
                    <span className="ms-auto text-sm font-extrabold text-brand-deep dark:text-blue-300">{points} نقطة</span>
                  ) : null}
                </div>

                {upload.detected_subject ? (
                  <p className="mt-2 text-xs text-ink-muted">
                    {upload.detected_subject}
                    {upload.detected_chapter ? ` · ${upload.detected_chapter}` : ""}
                    {upload.detected_lesson ? ` · ${upload.detected_lesson}` : ""}
                  </p>
                ) : null}

                {upload.review_status === "rejected" && upload.rejection_reason ? (
                  <p className="alert-error mt-3 text-xs leading-6">
                    سبب الرفض: {upload.rejection_reason}
                  </p>
                ) : null}

                {upload.review_status === "duplicate" ? (
                  <p className="alert-warning mt-3 text-xs leading-6">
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
