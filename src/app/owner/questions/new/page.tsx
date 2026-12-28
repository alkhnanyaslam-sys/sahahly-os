import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { requireAdminScope } from "@/lib/auth";
import { ownerTimeout } from "@/lib/owner-center";
import { loadSourceBooks, tableOf } from "@/lib/owner-questions-server";
import { INTERNAL_SOURCE_BOOK } from "@/lib/source-books";
import { createAdminClient } from "@/lib/supabase/server";
import {} from "@/components/owner/ui";
import { OwnerHead } from "../../_demo";
import { QuestionForm } from "@/components/owner/QuestionForm";

export const metadata: Metadata = { title: "سؤال جديد" };
export const dynamic = "force-dynamic";

export default async function OwnerQuestionNewPage() {
  await requireAdminScope("content.manage");
  const admin = createAdminClient();
  const [subjectsCache, sourceBooks] = await Promise.all([
    tableOf(admin, "bank_subjects_cache")
      .select("subject")
      .order("count", { ascending: false })
      .limit(100)
      .abortSignal(ownerTimeout()),
    loadSourceBooks(admin),
  ]);
  const subjects: string[] =
    !subjectsCache.error && Array.isArray(subjectsCache.data)
      ? subjectsCache.data.map((item: { subject: string }) => item.subject)
      : [];

  return (
    <div className="space-y-5">
      <OwnerHead back={false}
        title="إضافة سؤال جديد"
        sub="تحقق كامل قبل الحفظ: مادة وموضوع و4 اختيارات وإجابة وشرح. الافتراضي محجوز للمراجعة (held)، والنشر اختيار صريح لمصدر موثّق فقط."
      extra={<>
        <Link href="/owner/questions" className="nz-x-ghost">
          <DemoIcon name="arrow" size={16} /> رجوع للبنك
        </Link>
      </>} />
      <QuestionForm
        initial={{
          subject: "",
          topic: "",
          level: "",
          stage: "الثانوية العامة",
          format: "mcq",
          language: "ar",
          question: "",
          options: ["", "", "", ""],
          correctIndex: null,
          modelAnswer: "",
          explanation: "",
          sourceBook: INTERNAL_SOURCE_BOOK,
          answerStatus: "held",
          holdReason: "سؤال جديد بانتظار المراجعة",
        }}
        subjects={subjects}
        sourceBooks={sourceBooks.rows.map((book) => book.name)}
        figureUrls={[]}
      />
    </div>
  );
}
