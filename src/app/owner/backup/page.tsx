import type { Metadata } from "next";
import { requireAdminScope } from "@/lib/auth";
import { manifestTotals, SENSITIVE_BACKUP_TABLES } from "@/lib/backup-core";
import { BACKUP_BUCKET, listBackupManifests } from "@/lib/db-backup";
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


export default async function OwnerBackupPage() {
  await requireAdminScope("backup.manage");
  const admin = createAdminClient();

  const manifests = await listBackupManifests(10).catch(() => []);
  const latestRun = manifests[0] ?? null;
  const latestTotals = latestRun ? manifestTotals(latestRun) : null;
  const { data: files, error } = await admin.storage.from(BACKUP_BUCKET).list("", { limit: 200 });
  const backups = (files ?? [])
    .filter((item) => item.name.startsWith("db-") && item.name.endsWith(".ndjson.gz"))
    .map((item) => ({
      name: item.name,
      createdAt: item.created_at ?? null,
      size: Number((item.metadata as { size?: number } | null)?.size ?? 0),
    }))
    .sort((a, b) => (a.name < b.name ? 1 : -1));

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHead
        title="النسخ الاحتياطي والتصدير"
        description="نسخة مجزأة شاملة من كل جداول قاعدة البيانات الحية بما فيها بنك الأسئلة، بتتحفظ مضغوطة بأجزاء وبصمات سلامة في مخزن خاص، وتصدير CSV آمن للكيانات الأساسية. الاستعادة مش من هنا."
      />

      <section className="grid gap-4 sm:grid-cols-3" aria-label="حالة النسخ">
        <Stat
          label="أحدث نسخة مجزأة"
          value={latestRun ? (latestRun.status === "complete" ? "مكتملة" : latestRun.status === "failed" ? "فشلت جزئيًا" : "جارية/متوقفة") : "مفيش نسخ مجزأة"}
          detail={latestRun ? `${latestRun.runId} · ${formatDateTimeAr(latestRun.finishedAt ?? latestRun.updatedAt)}` : "ابدأ أول نسخة شاملة من الزرار تحت"}
        />
        <Stat
          label="صفوف محفوظة"
          value={latestTotals ? formatNumber(latestTotals.rows) : "—"}
          detail={latestTotals ? `${formatNumber(latestTotals.tablesDone)}/${formatNumber(latestTotals.tables)} جدول · ${formatNumber(latestTotals.parts)} جزء مضغوط` : "—"}
        />
        <Stat
          label="تحقق السلامة"
          value={latestRun ? (latestRun.verify.status === "passed" ? "ناجح" : latestRun.verify.status === "failed" ? "فشل" : "لسه") : "—"}
          detail={latestRun ? `${formatNumber(latestRun.verify.checkedRows)} صف اتفحصت بصماتها وأعدادها` : "—"}
        />
      </section>

      {error ? (
        <div className="alert alert-warning" role="alert">
          مقدرناش نقرا مخزن النسخ دلوقتي — ممكن الباكت لسه ما اتعملش (بيتعمل مع أول تشغيل) أو التخزين مشغول.
        </div>
      ) : null}

      <section className="card space-y-4 p-5" aria-label="إجراءات النسخ">
        <h2 className="text-lg font-extrabold text-ink">آلية النسخ الحالية</h2>
        <ul className="list-disc space-y-1 ps-5 text-sm leading-7 text-ink-soft">
          <li>الجرد حي من قاعدة البيانات نفسها (كل جداول public بما فيها <bdi>question_bank</bdi> وجداول التقييمات والمصادر والابتلاع)، فأي جدول جديد يدخل تلقائيًا بدل قائمة ثابتة تنسى.</li>
          <li>القراءة مجزأة: صفحة 500 صف بترتيب المفتاح الأساسي وتهدئة بين الصفحات، وكل جزء مضغوط (gzip) ببصمة sha256 في manifest — مفيش مسح كامل دفعة واحدة ولا تحميل في الذاكرة.</li>
          <li>كل استدعاء ميزانية ~45 ثانية؛ الواجهة تكرر لحد الاكتمال وتقدر توقف وتستأنف، والكرون اليومي (01:30 UTC) يبدأ/يستأنف تقدّمًا واحدًا وينبّه بالإيميل لو وقف على خطأ.</li>
          <li>أي تشبع/مهلة من القاعدة يوقف التقدم فورًا (paused) بدل الضغط عليها، والجدول الفاشل يبان بحالته تحت ولا يُخفى.</li>
          <li>التحقق مجزأ بنفس الأسلوب: تنزيل كل جزء، مطابقة بصمته، فكّه وعدّ صفوفه لكل جدول ومقارنتها بالـmanifest.</li>
          <li>الاحتفاظ بآخر 14 نسخة مجزأة مكتملة؛ غير المكتملة لا تُمس عشان تفضل قابلة للاستئناف.</li>
        </ul>
        <BackupActions />
        <div className="alert alert-warning" role="note">
          <span>
            <strong>حدود النسخة بصراحة:</strong> تشمل كل جداول public الحية وقت الجرد، لكنها مش لقطة
            لحظية واحدة (جدول بيتكتب أثناء النسخ ممكن يبان بصفوف أحدث من جدول قبله)، ومش بتشمل
            حسابات الدخول وكلمات السر (auth) ولا ملفات التخزين نفسها (صور الأوراق والمرفوعات) ولا
            الـviews. صفوف الجداول الحساسة (إعدادات/هواتف/رموز) بتفضل جوه الباكت الخاص ومش بتتعرض هنا أبدًا — اللي بيبان أسماء وأعداد وحالة بس.
          </span>
        </div>
      </section>

      {latestRun ? (
        <section className="card space-y-3 p-5" aria-label="جداول أحدث نسخة">
          <h2 className="font-extrabold text-ink">
            جداول أحدث نسخة ({latestRun.runId}) — {latestRun.scope === "full" ? "شاملة" : "محددة النطاق"} · {latestRun.inventorySource === "rpc" ? "جرد حي" : "قائمة احتياطية"}
          </h2>
          <div className="overflow-x-auto">
            <table className="table-clean min-w-[640px]">
              <thead>
                <tr>
                  <th scope="col">الجدول</th>
                  <th scope="col">الحالة</th>
                  <th scope="col">صفوف محفوظة</th>
                  <th scope="col">تقدير القاعدة</th>
                  <th scope="col">أجزاء</th>
                </tr>
              </thead>
              <tbody>
                {latestRun.tables.map((table) => (
                  <tr key={table.table}>
                    <td dir="ltr" className="text-left font-mono text-xs">
                      {table.table}
                      {SENSITIVE_BACKUP_TABLES.has(table.table) ? " (حساس — صفوفه مش بتتعرض)" : ""}
                    </td>
                    <td>
                      {table.status === "done" ? "خلص" : table.status === "failed" ? `فشل: ${table.error ?? ""}` : table.status === "running" ? "جارٍ" : "مستني"}
                    </td>
                    <td className="tabular-nums">{formatNumber(table.rows)}</td>
                    <td className="tabular-nums">{table.estimatedRows === null ? "—" : formatNumber(table.estimatedRows)}</td>
                    <td className="tabular-nums">{formatNumber(table.parts.length)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {manifests.length > 1 ? (
            <p className="text-xs text-ink-muted">
              نسخ سابقة: {manifests.slice(1).map((item) => `${item.runId} (${item.status}، ${formatNumber(manifestTotals(item).rows)} صف)`).join("، ")}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="card space-y-3 p-5" aria-label="قائمة النسخ">
        <h2 className="font-extrabold text-ink">ملفات النسخ القديمة أحادية الملف</h2>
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
