import { contestDb } from "./db";
import type { LedgerRow, UploadRow } from "./types";

/**
 * أرقام المشارك: من الدفتر والملفات، لا من عدّاد مخزَّن.
 * العدّاد المخزَّن بيتفرّق عن الدفتر مع أول تصحيح، والدفتر هو الحقيقة.
 */

export interface ParticipantStats {
  points: number;
  approved: number;
  pending: number;
  rejected: number;
  duplicate: number;
  totalUploads: number;
  rank: number | null;
}

export async function participantStats(
  contestId: string,
  participantId: string
): Promise<ParticipantStats> {
  const db = contestDb();

  const [ledgerResult, uploadsResult, rankResult] = await Promise.all([
    db.from<Pick<LedgerRow, "points">>("contest_points_ledger").select("points").eq("participant_id", participantId),
    db.from<Pick<UploadRow, "review_status">>("contest_uploads").select("review_status").eq("participant_id", participantId),
    db.rpc<Array<{ position: number }>>("contest_my_rank", { p_contest_id: contestId }),
  ]);

  const points = (ledgerResult.data ?? []).reduce((sum, row) => sum + (row.points ?? 0), 0);
  const uploads = uploadsResult.data ?? [];

  return {
    points,
    approved: uploads.filter((u) => u.review_status === "approved").length,
    pending: uploads.filter((u) => u.review_status === "pending" || u.review_status === "needs_review").length,
    rejected: uploads.filter((u) => u.review_status === "rejected").length,
    duplicate: uploads.filter((u) => u.review_status === "duplicate").length,
    totalUploads: uploads.length,
    rank: rankResult.data?.[0]?.position ?? null,
  };
}

export interface PrizeProgress {
  newQuestions: number;
  threshold: number;
  eligible: boolean;
}

/** تقدّم المشارك نحو حد الجايزة. الدالة بترجّع صف صاحبه فقط. */
export async function prizeProgress(contestId: string): Promise<PrizeProgress | null> {
  const db = contestDb();
  const { data } = await db.rpc<Array<{ new_questions: number; prize_threshold: number; eligible: boolean }>>(
    "contest_prize_progress",
    { p_contest_id: contestId }
  );
  const row = data?.[0];
  if (!row) return null;
  return {
    newQuestions: row.new_questions ?? 0,
    threshold: row.prize_threshold ?? 0,
    eligible: Boolean(row.eligible),
  };
}

export async function leaderboardFor(
  contestId: string,
  options: { limit?: number; centerId?: string | null } = {}
): Promise<Array<{ position: number; display_name: string; center_name: string | null; points: number; approved_uploads: number }>> {
  const db = contestDb();
  const { data } = await db.rpc<
    Array<{ position: number; display_name: string; center_name: string | null; points: number; approved_uploads: number }>
  >("contest_leaderboard", {
    p_contest_id: contestId,
    p_limit: options.limit ?? 10,
    p_center_id: options.centerId ?? null,
  });
  return data ?? [];
}
