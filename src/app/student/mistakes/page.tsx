import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import ReviewCard from "@/components/students/ReviewCard";
import StudentSections from "@/components/student/StudentSections";
import { dueReviewSentence } from "@/lib/utils";

export const metadata: Metadata = { title: "أخطائي" };
export const dynamic = "force-dynamic";

/**
 * «أخطائي» — قسم لوحده.
 *
 * كان جزء في نص صفحة «النهاردة» (`/student/today#review`)، والكارت في شبكة
 * الأقسام بيوّدي لنفس الصفحة بمرساة. يعني قسمين في كارت واحد: الطالب بيدوس
 * «أخطائي» فيدخل صفحة «النهاردة» تاني. دلوقتي ليه مسار خاص، ورجوعه بيرجّع
 * لكروت الأقسام زي أي قسم.
 */
export default async function StudentMistakesPage() {
  const student = await requireStudent();
  const admin = createAdminClient();

  const { count } = await admin
    .from("student_mistakes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", student.userId)
    .lte("last_seen_at", new Date().toISOString());

  const due = count ?? 0;

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-3xl lg:px-8">
      <StudentSections variant="bar" className="mt-4" />
      <header className="mt-5">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">أخطائي</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          كل سؤال غلطت فيه بيرجع لك في وقته. المراجعة أقصر من درس جديد، وبتثبّت اللي فات.
        </p>
      </header>

      <div className="mt-4">
        {due > 0 ? (
          <ReviewCard initialDue={due} />
        ) : (
          <div className="card p-6 text-center">
            <p className="text-2xl" aria-hidden="true">✅</p>
            <p className="mt-2 text-sm font-bold text-ink">مفيش أخطاء مستحقة النهاردة</p>
            <p className="mt-1 text-caption leading-6 text-ink-muted">
              {dueReviewSentence(0)} ابدأ كويز جديد، وأي سؤال تغلط فيه هيرجع لك هنا في وقته.
            </p>
            <Link href="/student/quiz/new" className="btn-student mt-4 px-5 py-2.5">
              ابدأ كويز جديد
              <ArrowLeft size={15} aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
