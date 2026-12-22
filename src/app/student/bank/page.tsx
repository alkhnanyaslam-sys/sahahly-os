import { redirect } from "next/navigation";
import StudentSections from "@/components/student/StudentSections";
import { personalizationFor, subjectInPersonalization } from "@/lib/student-personalization";
import BankBrowserClient from "@/components/student/BankBrowserClient";
import { requireStudent } from "@/lib/student-auth";
import { canReadBooks } from "@/lib/books-gate";
import { contentLanguageOf, printableCountsBySubject } from "@/lib/student-track";
import { withTimeout } from "@/lib/perf-cache";

export const dynamic = "force-dynamic";

/**
 * «بنك الأسئلة» في لوحة الطالب.
 *
 * العدد اللي على كل كارت بييجي من `printableCountsBySubject` — نفس العدّاد اللي
 * بيغذّي البوابة، مش عدد صفوف البنك. كارت بيقول رقم والطالب بيفتح يلاقي أقل =
 * رقم كدّاب، والرقم ده بيتقال للمالك.
 */
export default async function StudentBankPage() {
  const student = await requireStudent();
  // التخصيص الموحد: كروت مواد مسار الطالب بس. ملف ناقص بيروح يكمل
  // صفه وشعبته بدل ما يشوف كل مواد البنك.
  const personalization = await personalizationFor(student.userId);
  if (!personalization.complete) redirect("/student/track");
  const counts = await withTimeout(
    printableCountsBySubject(canReadBooks(student.email ?? null)),
    12000,
    new Map()
  );

  // نفس فلتر لغة قائمة التصفح (`api/student/bank`): لغة المادة نفسها
  // (`contentLanguageOf`) + الصفوف بلا لغة مسجّلة بس. جمع كل اللغات كان
  // بيطلع كارت رياضيات 216 والتصفح بيفتح على 72 — رقم بيكدب على الطالب.
  const bySubject = new Map<string, number>();
  for (const [key, value] of counts) {
    const [subject, language] = key.split("\u0000");
    if (!subject) continue;
    if (language && language !== contentLanguageOf(subject)) continue;
    bySubject.set(subject, (bySubject.get(subject) ?? 0) + value.printable);
  }

  const subjects = [...bySubject.entries()]
    .filter(([subject]) => subjectInPersonalization(personalization, subject))
    .map(([subject, printable]) => ({ subject, printable }))
    .sort((a, b) => b.printable - a.printable || a.subject.localeCompare(b.subject, "ar"));

  for (const subject of personalization.subjects) {
    if (!subjects.some((item) => item.subject === subject.name)) {
      subjects.push({ subject: subject.name, printable: 0 });
    }
  }

  return (
    <div className="mx-auto max-w-page px-4 py-6 sm:px-6">
      <StudentSections variant="bar" className="mb-5" />
      <header className="mb-4">
        <h1 className="text-xl font-extrabold text-ink">بنك الأسئلة</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          اختار المادة، وحلّ سؤال ورا سؤال. الإجابة بتظهر بعد ما تختار — مش قبلها.
        </p>
      </header>
      <BankBrowserClient subjects={subjects} />
    </div>
  );
}
