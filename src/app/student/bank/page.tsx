import StudentSections from "@/components/student/StudentSections";
import BankBrowserClient from "@/components/student/BankBrowserClient";
import { requireStudent } from "@/lib/student-auth";
import { bankCountsBySubject } from "@/lib/student-bank";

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
  await requireStudent();
  // العدّاد من نفس دالة التصفح: الرقم اللي على الكارت هو عدد اللي الطالب
  // هيشوفه لما يدوس — مصدر واحد، مش مصدرين بيتفقوا بالصدفة.
  const bySubject = await bankCountsBySubject();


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
