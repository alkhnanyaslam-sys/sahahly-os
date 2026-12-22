import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { BACKUP_BUCKET, BACKUP_TABLES } from "@/lib/db-backup";
import { createAdminClient } from "@/lib/supabase/server";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";
import { EmptyState, PageHead, Stat } from "@/components/owner/ui";
import { ExportButton } from "@/components/owner/ops-client";
import { BackupActions } from "./backup-client";

export const metadata: Metadata = { title: "النسخ الاحتياطي والتصدير" };
export const dynamic = "force-dynamic";

const EXPORTS = [
  { entity: "teachers", label: "المدرسون", note: "من غير أرقام الهواتف", filename: "teachers.csv" },
  { entity: "student_profiles", label: "طلاب المنصة", note: "من غير واتساب أو سن", filename: "student-profiles.csv" },
  { entity: "students", label: "طلاب المدرسين", note: "من غير هواتف الطالب وولي الأمر", filename: "teacher-students.csv" },
  { entity: "subjects", label: "المواد", note: "كل المواد وحالتها", filename: "subjects.csv" },
  { entity: "books", label: "الكتب والمصادر", note: "حالة الخدمة والترخيص", filename: "source-books.csv" },
] as const;

/** جداول مهمة مش في قائمة النسخ الحالية — بنقولها صريحة بدل ما نوهم باكتمال النسخة. */
const NOT_BACKED_UP = [
  "question_bank (بنك الأسئلة نفسه)",
  "exam_rounds",
  "assessment_questions / assessment_attempts",
  "source_books",
  "ingestion_files / ingestion_jobs / ingestion_logs",
  "ai_provider_log",
  "كاشات الأعداد (bank_subjects_cache / ministry_counts_cache)",
] as const;

export default async function OwnerBackupPage() {
  await requireAdminScope("backup.manage");
  const admin = createAdminClient();

  const { data: files, error } = await admin.storage.from(BACKUP_BUCKET).list("", { limit: 200 });
  const backups = (files ?? [])
    .filter((item) => item.name.startsWith("db-") && item.name.endsWith(".ndjson.gz"))
    .map((item) => ({
      name: item.name,
      createdAt: item.created_at ?? null,
      size: Number((item.metadata as { size?: number } | null)?.size ?? 0),
    }))
    .sort((a, b) => (a.name < b.name ? 1 : -1));
  const latest = backups[0] ?? null;

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHead
        title="النسخ الاحتياطي والتصدير"
        description="نسخة يومية تلقائية من جداول محددة بتتحفظ مضغوطة في مخزن خاص، وتصدير CSV آمن للكيانات الأساسية. الاستعادة مش من هنا."
      />

      <section className="grid gap-4 sm:grid-cols-3" aria-label="حالة النسخ">
        <Stat
          label="آخر نسخة"
          value={error ? "—" : latest ? formatDateTimeAr(latest.createdAt ?? latest.name) : "مفيش نسخ"}
          detail={latest ? latest.name : "لسه مفيش ملف نسخة في المخزن"}
        />
        <Stat label="نسخ محفوظة" value={error ? "—" : backups.length} detail="بيتسيب آخر 30 نسخة والباقي بيتمسح تلقائيًا" />
        <Stat label="جداول مشمولة" value={BACKUP_TABLES.length} detail="قائمة ثابتة في كود النسخ (db-backup.ts)" />
      </section>

      {error ? (
        <div className="alert alert-warning" role="alert">
          مقدرناش نقرا مخزن النسخ دلوقتي — ممكن الباكت لسه ما اتعملش (بيتعمل مع أول تشغيل) أو التخزين مشغول.
        </div>
      ) : null}

      <section className="card space-y-4 p-5" aria-label="إجراءات النسخ">
        <h2 className="text-lg font-extrabold text-ink">آلية النسخ الحالية</h2>
        <ul className="list-disc space-y-1 ps-5 text-sm leading-7 text-ink-soft">
          <li>مجدولة يوميًا 01:30 UTC عبر Vercel Cron (<bdi>/api/cron/backup</bdi>)، ولو فشلت بيتبعت إيميل للمالك والكرون بيبان فاشل.</li>
          <li>كل نسخة ملف واحد مضغوط (NDJSON داخل gzip) في باكت خاص <bdi>{BACKUP_BUCKET}</bdi>، واسمها فيه التاريخ والوقت ومفيش نسخة بتتكتب فوق نسخة.</li>
          <li>لو جدول واحد فشل في القراءة، النسخة كلها بتعتبر فاشلة ومش بتتحفظ كنسخة ناجحة.</li>
          <li>الاحتفاظ بآخر 30 نسخة بس؛ الأقدم بيتمسح بعد كل نسخة ناجحة.</li>
        </ul>
        <BackupActions />
        <div className="alert alert-warning" role="note">
          <span>
            <strong>الاستبعادات بصراحة:</strong> النسخة مش شاملة كل حاجة. الجداول دي مش في قائمة النسخ الحالية:{" "}
            {NOT_BACKED_UP.join("، ")}. وكمان ملفات التخزين نفسها (صور الأوراق والملفات المرفوعة) مش جزء من نسخة قاعدة البيانات.
            إضافة جدول للقائمة تعديل كود لازم يتراجع، مش زرار هنا.
          </span>
        </div>
      </section>

      <section className="card space-y-3 p-5" aria-label="قائمة النسخ">
        <h2 className="font-extrabold text-ink">النسخ المحفوظة</h2>
        {backups.length === 0 ? (
          <EmptyState title="مفيش نسخ محفوظة لسه" description="شغّل نسخة دلوقتي من الزرار اللي فوق أو استنى الجدولة اليومية." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-clean min-w-[560px]">
              <thead>
                <tr>
                  <th scope="col">الملف</th>
                  <th scope="col">اتعملت</th>
                  <th scope="col">الحجم المضغوط</th>
                </tr>
              </thead>
              <tbody>
                {backups.slice(0, 30).map((backup) => (
                  <tr key={backup.name}>
                    <td dir="ltr" className="text-left font-mono text-xs">{backup.name}</td>
                    <td className="whitespace-nowrap">{backup.createdAt ? formatDateTimeAr(backup.createdAt) : "—"}</td>
                    <td className="tabular-nums">{backup.size ? `${formatNumber(Math.round(backup.size / 1024))} كيلوبايت` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card space-y-4 p-5" aria-label="تصدير الكيانات">
        <div>
          <h2 className="font-extrabold text-ink">تصدير كيانات آمن (CSV)</h2>
          <p className="mt-1 text-sm text-ink-muted">
            أعمدة صريحة آمنة بس — من غير هواتف ولا أسرار ولا كلمات سر — وكل تصدير بيتسجل في سجل النشاط. حد أقصى 5000 صف لكل ملف.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EXPORTS.map((item) => (
            <li key={item.entity} className="rounded-xl border border-line bg-surface p-4">
              <p className="font-bold text-ink">{item.label}</p>
              <p className="mb-3 mt-1 text-xs text-ink-muted">{item.note}</p>
              <ExportButton url={`/api/owner/backup?entity=${item.entity}`} label="تصدير CSV" fallbackName={item.filename} />
            </li>
          ))}
        </ul>
      </section>

      <section className="alert alert-info" role="note" aria-label="الاستعادة والاستيراد">
        <span>
          <strong>الاستعادة والاستيراد:</strong> مفيش زرار استعادة هنا عن قصد. استرجاع نسخة فوق بيانات شغالة إجراء مدمر
          محتاج موافقة صريحة من المالك وتنفيذ خارجي مدروس (فك الملف وإعادة إدخال الجداول بترتيب العلاقات،
          ويفضل على مشروع تجريبي الأول). نفس الكلام على استيراد بيانات جماعي: مش متاح من الواجهة دي،
          وأي استيراد لازم يعدي بمراجعة وتدقيق قبل ما يلمس الإنتاج.
        </span>
      </section>
    </main>
  );
}
