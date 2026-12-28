import { NextResponse, type NextRequest } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * مهمة التنظيف — قراءة فقط في الوقت الحالي.
 *
 * القواعد اللي اتفق عليها صاحب المنتج:
 * - الورقة الأصلية (الصورة) بس هي اللي تتحذف، وبعد 90 يومًا من اعتماد الدرجة.
 * - الدرجات والإجابات والنص المستخرج والملخصات بتفضل للأبد.
 * - أي حاجة هي الدليل الوحيد ممنوع تتحذف.
 *
 * المسار ده ما بيحذفش أي حاجة النهاردة: بيرجّع تقرير Dry run بالأرقام والحجم،
 * وبيقول لكل ملف ليه مؤهل. الحذف الحقيقي بيتفعّل بعد موافقة صريحة، وبعد ما
 * التقرير ده يتراجع.
 */

const RAW_BUCKET = "raw-submissions";
const PAPER_RETENTION_DAYS = 90;
const HEADERS = { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

interface Candidate {
  submission_id: string;
  path: string;
  byte_size: number;
  reason: string;
}

interface Skipped {
  submission_id: string;
  path: string;
  reason: string;
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

export async function GET(_request: NextRequest) {
  try {
    await requireApiAdminScope("backup.manage");
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: HEADERS });
    }
    return NextResponse.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500, headers: HEADERS });
  }

  const admin = createAdminClient();

  const { data: rows, error } = await admin
    .from("submissions")
    .select("id, status, approved_at, raw_files_urls, graded_pdf_url")
    .in("status", ["approved", "sent_to_parent"])
    .order("approved_at", { ascending: true })
    .limit(5000);

  if (error) {
    // الخطأ الخام للتسجيل الخادمي بس، والرد رسالة عامة (بند أمن ٢٠).
    console.error("[owner/cleanup] submissions read failed:", error.message);
    return NextResponse.json({ error: "تعذر قراءة التسليمات. حاول تاني بعد شوية." }, { status: 500, headers: HEADERS });
  }

  const cutoff = daysAgo(PAPER_RETENTION_DAYS);
  const candidates: Candidate[] = [];
  const skipped: Skipped[] = [];
  let totalBytes = 0;

  // هل الورقة هي الدليل الوحيد؟ لو مفيش درجات مسجلة ولا نص مستخرج، منلمسهاش.
  const submissionIds = (rows ?? []).map((row) => row.id);
  const evidence = new Map<string, { grades: number; transcript: boolean }>();
  if (submissionIds.length > 0) {
    const { data: gradeRows } = await admin
      .from("question_grades")
      .select("submission_id")
      .in("submission_id", submissionIds);
    for (const row of gradeRows ?? []) {
      const current = evidence.get(row.submission_id) ?? { grades: 0, transcript: false };
      current.grades += 1;
      evidence.set(row.submission_id, current);
    }
  }

  for (const row of rows ?? []) {
    const paths = Array.isArray(row.raw_files_urls)
      ? row.raw_files_urls.filter((item): item is string => typeof item === "string" && item.length > 0)
      : [];
    if (paths.length === 0) continue;

    const approvedOldEnough = Boolean(row.approved_at) && new Date(row.approved_at as string).toISOString() < cutoff;
    const gradeCount = evidence.get(row.id)?.grades ?? 0;

    for (const path of paths) {
      if (gradeCount === 0) {
        skipped.push({ submission_id: row.id, path, reason: "مفيش درجات مسجلة — الورقة هي الدليل الوحيد" });
        continue;
      }
      if (!approvedOldEnough) {
        skipped.push({ submission_id: row.id, path, reason: `معتمدة من أقل من ${PAPER_RETENTION_DAYS} يوم` });
        continue;
      }

      // الحجم من التخزين نفسه، مش تخمين.
      const folder = path.split("/").slice(0, -1).join("/");
      const fileName = path.split("/").pop() ?? "";
      const { data: listed } = await admin.storage.from(RAW_BUCKET).list(folder, { search: fileName, limit: 100 });
      const size = (listed ?? []).find((item) => item.name === fileName)?.metadata?.size ?? 0;

      candidates.push({
        submission_id: row.id,
        path,
        byte_size: Number(size) || 0,
        reason: `معتمدة قبل ${PAPER_RETENTION_DAYS} يوم وفيه ${gradeCount} درجة مسجلة`,
      });
      totalBytes += Number(size) || 0;
    }
  }

  return NextResponse.json(
    {
      dry_run: true,
      deleted_anything: false,
      retention_days: PAPER_RETENTION_DAYS,
      scanned_approved_submissions: rows?.length ?? 0,
      candidates_count: candidates.length,
      candidates_bytes: totalBytes,
      candidates: candidates.slice(0, 50),
      skipped_count: skipped.length,
      skipped_reasons: skipped.slice(0, 20),
      note:
        "ده تقرير فقط: مفيش أي ملف اتحذف. الحذف الحقيقي محتاج موافقة صريحة من صاحب المنتج بعد مراجعة الأرقام دي.",
    },
    { status: 200, headers: HEADERS }
  );
}
