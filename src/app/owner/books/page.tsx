import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout, pageCount, parsePage } from "@/lib/owner-center";
import { bankTable, loadSourceBooks, tableOf } from "@/lib/owner-questions-server";
import { isDocumentedAllowedSourceBook } from "@/lib/source-books";
import { createAdminClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";
import { EmptyState, Field, FilterForm, Pagination } from "@/components/owner/ui";
import { OwnerHead } from "../_demo";
import BooksManager, {
  type BookOption,
  type GradeOption,
  type OwnerBook,
} from "@/components/owner/BooksManager";
import { SourceBooksPanel, type SourceBookPanelRow } from "@/components/owner/SourceBooksPanel";

export const metadata: Metadata = { title: "الكتب والمصادر" };
export const dynamic = "force-dynamic";

type Tab = "sources" | "library" | "external";
type Admin = ReturnType<typeof createAdminClient>;

const TABS: { key: Tab; label: string }[] = [
  { key: "sources", label: "مصادر البنك" },
  { key: "library", label: "مكتبة الكتب الرسمية" },
  { key: "external", label: "الكتب الخارجية" },
];

interface LibraryRow {
  id: string;
  title: string;
  subject: string | null;
  subject_variant: string | null;
  url: string | null;
  file_name: string | null;
  grade_label: string | null;
  stage_label: string | null;
}

function escapeIlike(value: string): string {
  return value.replace(/[%_\\]/g, (char) => `\\${char}`);
}

/** عدّ أسئلة كل مصدر: عدّ مفهرس لكل كتاب بدفعات صغيرة متسلسلة وسقف معقول. */
async function sourceQuestionCounts(
  admin: Admin,
  names: string[]
): Promise<Map<string, number | null>> {
  const counts = new Map<string, number | null>();
  const capped = names.slice(0, 80);
  for (let start = 0; start < capped.length; start += 6) {
    const chunk = capped.slice(start, start + 6);
    const results = await Promise.all(
      chunk.map(async (name) => {
        const { count, error } = await bankTable(admin)
          .select("id", { count: "exact", head: true })
          .eq("source_book", name)
          .abortSignal(ownerTimeout());
        return { name, count: error || typeof count !== "number" ? null : count };
      })
    );
    for (const result of results) counts.set(result.name, result.count);
  }
  return counts;
}

export default async function OwnerBooksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminScope("books.view");
  const params = await searchParams;
  const rawTab = typeof params.tab === "string" ? params.tab : "";
  const tab: Tab = rawTab === "sources" || rawTab === "library" ? rawTab : "external";
  const admin = createAdminClient();

  return (
    <div className="space-y-5">
      <OwnerHead
        title="الكتب والمصادر"
        sub="لا يُنشر مصدر تجاري إلا بترخيص مكتوب يسمي الكتاب والناشر وحق النشر الرقمي."
      />
      <nav className="tabs flex flex-wrap gap-2" aria-label="أقسام الكتب والمصادر">
        {TABS.map((item) => (
          <Link
            key={item.key}
            href={`/owner/books?tab=${item.key}`}
            aria-current={tab === item.key ? "page" : undefined}
            className={tab === item.key ? "nz-x-btn sm" : "nz-x-ghost"}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {tab === "sources" ? <SourcesTab admin={admin} /> : null}
      {tab === "library" ? <LibraryTab admin={admin} params={params} /> : null}
      {tab === "external" ? <ExternalTab admin={admin} /> : null}
    </div>
  );
}

async function SourcesTab({ admin }: { admin: Admin }) {
  const { rows, error } = await loadSourceBooks(admin);
  if (error) return <p role="alert" className="alert-error">{error}</p>;
  if (rows.length === 0)
    return <EmptyState title="لا مصادر مسجلة" description="سجل source_books فارغ." />;
  const counts = await sourceQuestionCounts(admin, rows.map((row) => row.name));
  const panelRows: SourceBookPanelRow[] = rows.map((row) => ({
    name: row.name,
    kind: row.kind ?? null,
    serving: row.serving ?? null,
    license_status: row.license_status ?? null,
    license_note: row.license_note ?? null,
    questionCount: counts.get(row.name) ?? null,
    documentedAllowed: isDocumentedAllowedSourceBook(row),
  }));
  return <SourceBooksPanel books={panelRows} />;
}

async function LibraryTab({
  admin,
  params,
}: {
  admin: Admin;
  params: Record<string, string | string[] | undefined>;
}) {
  const text = (key: string) =>
    (typeof params[key] === "string" ? (params[key] as string) : "").trim().slice(0, 120);
  const q = text("q");
  const subject = text("subject");
  const stage = text("stage");
  const grade = text("grade");
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") urlParams.set(key, value);
  }
  const { page, pageSize, from, to } = parsePage(urlParams, 25);

  let query = tableOf(admin, "library_books").select(
    "id, title, subject, subject_variant, url, file_name, grade_label, stage_label",
    { count: "estimated" }
  );
  if (q) query = query.ilike("title", `%${escapeIlike(q)}%`);
  if (subject) query = query.ilike("subject", `%${escapeIlike(subject)}%`);
  if (stage) query = query.ilike("stage_label", `%${escapeIlike(stage)}%`);
  if (grade) query = query.ilike("grade_label", `%${escapeIlike(grade)}%`);

  const { data, error, count } = await query
    .order("title", { ascending: true })
    .range(from, to)
    .abortSignal(ownerTimeout(10000));
  const rows = (Array.isArray(data) ? data : []) as LibraryRow[];
  const total = typeof count === "number" ? count : null;

  return (
    <div className="space-y-4">
      <FilterForm action="/owner/books">
        <input type="hidden" name="tab" value="library" />
        <Field label="بحث في العنوان">
          <input className="input" name="q" defaultValue={q} />
        </Field>
        <Field label="المادة تحتوي">
          <input className="input" name="subject" defaultValue={subject} />
        </Field>
        <Field label="المرحلة تحتوي">
          <input className="input" name="stage" defaultValue={stage} placeholder="ثانوي" />
        </Field>
        <Field label="الصف يحتوي">
          <input className="input" name="grade" defaultValue={grade} />
        </Field>
      </FilterForm>
      {error ? (
        <p role="alert" className="alert-error">تعذّرت قراءة مكتبة الكتب الرسمية. أعد التحميل.</p>
      ) : rows.length === 0 ? (
        <EmptyState title="لا كتب مطابقة" description="غيّر فلاتر البحث." />
      ) : (
        <>
          <p className="text-sm font-semibold text-ink-muted">
            {total === null
              ? `عرض ${formatNumber(rows.length)} كتاب`
              : `الإجمالي تقريبًا: ${formatNumber(total)} كتاب`}
          </p>
          <div className="nz-x-card nz-x-mb" style={{ overflowX: "auto" }}>
            <table className="table-clean min-w-[860px]">
              <thead>
                <tr>
                  <th>الكتاب</th>
                  <th>المادة</th>
                  <th>المرحلة / الصف</th>
                  <th>الملف</th>
                  <th>معاينة</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="max-w-md font-semibold text-ink">{row.title}</td>
                    <td>
                      {row.subject ?? "—"}
                      {row.subject_variant ? (
                        <span className="text-ink-muted"> · {row.subject_variant}</span>
                      ) : null}
                    </td>
                    <td>
                      {row.stage_label ?? "—"}
                      {row.grade_label ? ` / ${row.grade_label}` : ""}
                    </td>
                    <td className="max-w-52 text-xs" dir="ltr">{row.file_name ?? "—"}</td>
                    <td>
                      {row.url ? (
                        <a href={row.url} target="_blank" rel="noreferrer" className="nz-x-ghost">
                          فتح الأصلي <DemoIcon name="link" size={15} />
                        </a>
                      ) : (
                        <span className="text-ink-muted">بلا رابط</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            basePath="/owner/books"
            page={page}
            pages={pageCount(total, pageSize)}
            searchParams={{ tab: "library", q, subject, stage, grade }}
          />
        </>
      )}
    </div>
  );
}

async function ExternalTab({ admin }: { admin: Admin }) {
  const [stages, grades, subjects, books] = (await Promise.all([
    admin.from("education_stages").select("id, name, sort_order").order("sort_order"),
    admin.from("education_grades").select("id, name, stage_id, sort_order").order("sort_order"),
    tableOf(admin, "subjects").select("id, name").eq("is_active", true).order("name").abortSignal(ownerTimeout()),
    tableOf(admin, "external_books")
      .select(
        "id, title, publisher, book_type, stage_label, grade_label, subject_label, file_name, byte_size, page_count, chunk_count, status, index_note, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(500)
      .abortSignal(ownerTimeout(10000)),
  ])) as { data: Record<string, unknown>[] | null }[];

  const stageOptions: BookOption[] = (stages.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
  }));
  const gradeOptions: GradeOption[] = (grades.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    stage_id: String(row.stage_id),
  }));
  const subjectOptions: BookOption[] = (subjects.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
  }));

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm leading-6 text-ink-muted">
        الكتاب الخارجي مرجع أسلوب ومستوى للنموذج وقت التوليد، مش بنك أسئلة: الأسئلة بتتولد من
        المنهج، والكتاب بيحدد الصعوبة والتغطية وشكل السؤال. مفيش نقل حرفي لأسئلة الكتاب.
      </p>
      <BooksManager
        stages={stageOptions}
        grades={gradeOptions}
        subjects={subjectOptions}
        initialBooks={(books.data ?? []) as unknown as OwnerBook[]}
      />
    </div>
  );
}
