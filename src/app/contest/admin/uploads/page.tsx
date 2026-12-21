import { requireContestStaff } from "@/lib/contest/auth";
import { contestDb } from "@/lib/contest/db";
import type { ParticipantRow, UploadRow } from "@/lib/contest/types";
import ReviewTable from "./review-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "مراجعة المحتوى" };

export default async function UploadsReviewPage() {
  await requireContestStaff("reviewer");

  const db = contestDb();
  const [uploadsResult, participantsResult] = await Promise.all([
    db.from<UploadRow>("contest_uploads").select("*").order("created_at", { ascending: false }).limit(200),
    db.from<ParticipantRow>("contest_participants").select("id, display_name").limit(1000),
  ]);

  const names = new Map((participantsResult.data ?? []).map((p) => [p.id, p.display_name]));
  const uploads = uploadsResult.data ?? [];

  const rows = uploads.map((upload) => {
    const quality = (upload.classification?.quality ?? {}) as {
      quality_score?: number;
      clarity?: number;
      completeness?: number;
      evidence?: string[];
    };
    const classification = (upload.classification ?? {}) as {
      confidence?: number;
      needs_human_review?: boolean;
      warnings?: string[];
    };

    return {
      id: upload.id,
      file: upload.original_filename,
      participant: names.get(upload.participant_id) ?? "—",
      subject: upload.detected_subject,
      chapter: upload.detected_chapter,
      lesson: upload.detected_lesson,
      quality: upload.quality_score ?? quality.quality_score ?? null,
      clarity: quality.clarity ?? null,
      completeness: quality.completeness ?? null,
      confidence: classification.confidence ?? null,
      evidence: (quality.evidence ?? []).slice(0, 3),
      warnings: (classification.warnings ?? []).slice(0, 3),
      text_state: upload.text_state ?? "pending",
      review_status: upload.review_status,
      rejection_reason: upload.rejection_reason,
      created_at: upload.created_at,
    };
  });

  const counts = {
    pending: rows.filter((r) => r.review_status === "pending" || r.review_status === "needs_review").length,
    approved: rows.filter((r) => r.review_status === "approved").length,
    rejected: rows.filter((r) => r.review_status === "rejected").length,
    duplicate: rows.filter((r) => r.review_status === "duplicate").length,
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold">مراجعة المحتوى</h1>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          الاعتماد هو اللحظة الوحيدة اللي بتتحول فيها الملفات إلى نقاط. الأسئلة والملخص بيتولّدوا بعد الاعتماد فقط.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "مستني مراجعة", value: counts.pending },
          { label: "معتمد", value: counts.approved },
          { label: "مرفوض", value: counts.rejected },
          { label: "مكرر", value: counts.duplicate },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">{card.label}</p>
            <p className="mt-1 text-2xl font-extrabold text-sky-700">{card.value}</p>
          </div>
        ))}
      </section>

      <ReviewTable rows={rows} />
    </div>
  );
}
