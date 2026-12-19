import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import { requireSuperAdmin } from "@/lib/auth";
import BooksManager, {
  type BookOption,
  type GradeOption,
  type OwnerBook,
} from "@/components/owner/BooksManager";

export const metadata: Metadata = { title: "الكتب الخارجية" };
export const dynamic = "force-dynamic";

/**
 * الكتب الخارجية — رفع المالك فقط.
 *
 * الكتاب هنا مرجع أسلوب ومستوى للنموذج وقت التوليد، مش بنك أسئلة: الأسئلة
 * بتتولد من المنهج، والكتاب بيحدد الصعوبة والتغطية وشكل السؤال.
 */
export default async function OwnerBooksPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const [stages, grades, subjects, books] = (await Promise.all([
    admin.from("education_stages").select("id, name, sort_order").order("sort_order"),
    admin.from("education_grades").select("id, name, stage_id, sort_order").order("sort_order"),
    admin.from("subjects").select("id, name").eq("is_active", true).order("name"),
    (admin.from("external_books") as any)
      .select(
        "id, title, publisher, book_type, stage_label, grade_label, subject_label, file_name, byte_size, page_count, chunk_count, status, index_note, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(500),
  ])) as { data: any[] | null }[];

  const stageOptions: BookOption[] = (stages.data ?? []).map((row) => ({ id: row.id, name: row.name }));
  const gradeOptions: GradeOption[] = (grades.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    stage_id: row.stage_id,
  }));
  const subjectOptions: BookOption[] = (subjects.data ?? []).map((row) => ({ id: row.id, name: row.name }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-owner-ink">الكتب الخارجية</h1>
        <p className="mt-2 max-w-3xl text-sm font-semibold text-owner-body">
          الكتاب بيحدد المستوى والأسلوب والتغطية والصعوبة، والأسئلة بتتولد من المنهج على أساسه.
          مفيش نقل حرفي لأسئلة الكتاب. التصنيف إجباري عشان طلب فيزياء تالتة ثانوي مايسحبش غير مراجع
          تالتة ثانوي فيزياء.
        </p>
      </div>

      <BooksManager
        stages={stageOptions}
        grades={gradeOptions}
        subjects={subjectOptions}
        initialBooks={(books.data ?? []) as OwnerBook[]}
      />
    </div>
  );
}
