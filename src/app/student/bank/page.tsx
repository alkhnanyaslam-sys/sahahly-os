import StudentSections from "@/components/student/StudentSections";
import BankBrowserClient from "@/components/student/BankBrowserClient";
import { requireStudent } from "@/lib/student-auth";
import { canReadBooks } from "@/lib/books-gate";
import { contentLanguageOf, printableCountsBySubject } from "@/lib/student-track";

export const dynamic = "force-dynamic";

/**
 * «بنك الأسئلة» في لوحة الطالب.
 *
 * العدد اللي على كل كارت بييجي من `printableCountsBySubject` — نفس العدّاد اللي
 * بيغذّي البوابة، مش عدد صفوف البنك. كارت بيقول رقم والطالب بيفتح يلاقي أقل =
 * رقم كدّاب، والرقم ده بيتقال للمالك.
 *
 * الصفحة بتحمّل المواد وأعدادها بس. مفيش سؤال واحد بيتبعت للمتصفح قبل
 * «ابدأ الامتحان» — القايمة والأعداد مش محتوى، والأسئلة بتتولد جوّه الجلسة.
 */
export default async function StudentBankPage() {
  const student = await requireStudent();
  const counts = await printableCountsBySubject(canReadBooks(student.email ?? null));

  const bySubject = new Map<string, number>();
  for (const [key, value] of counts) {
    const [subject, language] = key.split("\u0000");
    if (!subject) continue;
    // نفس فلتر اللغة اللي التصفح بيستخدمه: الصف بلا لغة مسموح، وغير كده لازم
    // يطابق لغة المادة. جمع كل اللغات على مادة واحدة كان بيعطي كارت
    // «الكيمياء ٢١٩٦» والتصفح ١٥٩٤ — رقم في الشاشة مش مطابق للواقع.
    if (language && language !== contentLanguageOf(subject)) continue;
    bySubject.set(subject, (bySubject.get(subject) ?? 0) + value.printable);
  }

  const subjects = [...bySubject.entries()]
    .map(([subject, printable]) => ({ subject, printable }))
    .sort((a, b) => b.printable - a.printable || a.subject.localeCompare(b.subject, "ar"));

  return (
    <div className="mx-auto max-w-page px-4 py-6 sm:px-6">
      <StudentSections variant="bar" className="mb-5" />
      <header className="mb-4">
        <h1 className="text-xl font-extrabold text-ink">بنك الأسئلة</h1>
        <p className="mt-1 text-sm leading-7 text-ink-soft">
          اختار المادة، بعدين الفصول، بعدين الإعدادات. الأسئلة بتظهر لما تدوس «ابدأ الامتحان» — مش قبلها.
        </p>
      </header>
      <BankBrowserClient subjects={subjects} />
    </div>
  );
}
