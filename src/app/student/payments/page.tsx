import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MessageCircle } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatEGP, formatMonthLabel, formatNumber } from "@/lib/utils";
import StudentSignOut from "@/components/student/StudentSignOut";
import { activationHref } from "@/lib/wa-link";
import { priceSentence } from "@/lib/pricing";
import WhatsAppAction from "@/components/dashboard/WhatsAppAction";
import { studentDraft } from "@/lib/whatsapp-link";
import StudentSections from "@/components/student/StudentSections";
import { subscriptionPriceSentence, trialSentence, trialState } from "@/lib/student-trial";
import StudentBell from "@/components/student/StudentBell";

export const metadata: Metadata = { title: "المدفوعات" };

// زر واتساب التفعيل: الاشتراك بيتفق عليه مع المنصة، والرسالة بتتكتب في واتساب مش من الموقع.
export const dynamic = "force-dynamic";

interface StudentPaymentRow {
  id: string;
  teacher_id: string;
  student_id: string;
  month: string;
  amount: number | string;
  status: string;
  requested_at: string | null;
  requested_note: string | null;
  proof_uploaded_at: string | null;
  settled_at: string | null;
  decision_note: string | null;
}

/**
 * مدفوعات الطالب: المبلغ المطلوب، ورقم التحويل الخاص بالمدرس، ورفع إثبات التحويل.
 * مفيش بوابة دفع ولا بيانات كارت، والموقع مش بيخصم أي مبلغ.
 * رقم التحويل بيظهر هنا فقط، لصاحب الطلب، ومش في أي صفحة عامة.
 */
export default async function StudentPaymentsPage() {
  const student = await requireStudent();
  const trial = trialState(student.createdAt);
  const admin = createAdminClient();

  const digits = (student.whatsapp || "").replace(/\D/g, "");
  const variants = Array.from(
    new Set(
      [digits, digits.replace(/^20/, "0"), digits.slice(-10), digits.slice(-9)].filter(
        (value) => value.length >= 9
      )
    )
  );
  const phoneClauses = variants.flatMap((value) => [
    `student_phone.eq.${value}`,
    `parent_phone.eq.${value}`,
  ]);

  let rosterIds: string[] = [];
  if (phoneClauses.length) {
    const { data: roster } = await admin
      .from("students")
      .select("id")
      .or(phoneClauses.join(","))
      .limit(20);
    rosterIds = (roster ?? []).map((row) => row.id as string);
  }

  const { data: linked } = await admin
    .from("students")
    .select("id")
    .eq("portal_user_id", student.userId);
  for (const row of linked ?? []) {
    const id = row.id as string;
    if (!rosterIds.includes(id)) rosterIds.push(id);
  }

  const ownerFilter = rosterIds.length
    ? `portal_user_id.eq.${student.userId},student_id.in.(${rosterIds.join(",")})`
    : `portal_user_id.eq.${student.userId}`;

  const { data } = await admin
    .from("payments")
    .select(
      "id, teacher_id, student_id, month, amount, status, requested_at, requested_note, proof_uploaded_at, settled_at, decision_note"
    )
    .or(ownerFilter)
    .not("requested_at", "is", null)
    .order("requested_at", { ascending: false })
    .limit(24);

  const requests = (data ?? []) as StudentPaymentRow[];

  const teacherIds = Array.from(new Set(requests.map((row) => row.teacher_id)));
  const rosterStudentIds = Array.from(new Set(requests.map((row) => row.student_id)));

  const [teachersResult, codesResult] = await Promise.all([
    teacherIds.length
      ? admin
          .from("teachers")
          .select("id, phone, payment_number, payment_wallet")
          .in("id", teacherIds)
      : Promise.resolve({ data: null }),
    rosterStudentIds.length
      ? admin.from("students").select("id, student_code").in("id", rosterStudentIds)
      : Promise.resolve({ data: null }),
  ]);

  const transferByTeacher = new Map(
    (teachersResult.data ?? []).map((row) => [
      row.id as string,
      {
        number: ((row.payment_number as string) ?? "").trim(),
        wallet: ((row.payment_wallet as string) ?? "").trim(),
        phone: ((row.phone as string) ?? "").trim(),
      },
    ])
  );
  const codeByStudent = new Map(
    (codesResult.data ?? []).map((row) => [row.id as string, (row.student_code as string) ?? ""])
  );

  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 lg:max-w-3xl lg:px-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted">حسابك</p>
          <h1 className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-ink">المدفوعات</h1>
        </div>
        <div className="flex items-center gap-2">
          <StudentBell userId={student.userId} />
          <StudentSignOut />
        </div>
      </header>

      <StudentSections variant="bar" />

      <div
        className={`mt-4 rounded-card border px-4 py-3 text-sm ${
          trial.expired
            ? "border-amber-200 bg-amber-50 text-amber-900"
            : "border-sky-100 bg-sky-50/60 text-sky-900"
        }`}
      >
        <p className="font-semibold">{trialSentence(trial)}</p>
        <p className="mt-1 text-xs leading-6">{subscriptionPriceSentence()}</p>
      </div>

      <p className="mt-4 rounded-card border border-line bg-surface-muted px-4 py-3.5 text-caption leading-7 text-ink-soft">
        الاشتراك للمنصة، مش للمدرس: بتفتح واتساب برسالة جاهزة، والمنصة بتفعّل حسابك بعد الاتفاق. مفيش
        بوابة دفع على الموقع، ومفيش سحب تلقائي، ومفيش بيانات كارت.
      </p>

      {/* الزر ده ثابت لكل طالب، مش جوه قايمة طلبات المدرس:
          الطالب اللي لسه معندوش طلب دفع كان ملوش أي طريقة يشترك من الصفحة دي. */}
      <div className="card mt-3 px-4 py-3.5">
        <p className="text-sm font-bold text-ink">عايز تفعّل اشتراكك؟</p>
        <p className="mt-1 text-xs leading-6 text-ink-soft">
          ابعتلنا على واتساب برسالة جاهزة فيها اسمك وحالة حسابك، وهنفعّلك على طول.
        </p>
        <a
          href={activationHref({
            kind: "student",
            name: student.fullName,
            state: trial.expired ? "التجربة خلصت" : trialSentence(trial),
            priceSentence: priceSentence("student", null),
          })}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-pill bg-whatsapp px-4 py-2 text-sm font-bold text-white shadow-pop hover:bg-whatsapp-hover"
        >
          <MessageCircle size={16} aria-hidden="true" />
          اشترك — كلّمنا على واتساب
        </a>
      </div>

      {requests.length ? (
        <div className="mt-5 space-y-3">
          {requests.map((request) => {
            const settled = Boolean(request.settled_at);
            const proofSent = Boolean(request.proof_uploaded_at);
            const transfer = transferByTeacher.get(request.teacher_id);
            const code = codeByStudent.get(request.student_id) ?? "";

            return (
              <section key={request.id} className="card px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-ink">{formatMonthLabel(request.month)}</h2>
                    <p className="mt-1 text-xl font-bold text-ink">{formatEGP(Number(request.amount ?? 0))}</p>
                    {request.requested_note ? (
                      <p className="mt-1 text-xs leading-6 text-ink-muted">{request.requested_note}</p>
                    ) : null}
                  </div>
                  {settled ? (
                    <span className="badge-success inline-flex items-center gap-1">
                      <CheckCircle2 size={13} aria-hidden="true" />
                      الفلوس وصلت
                    </span>
                  ) : proofSent ? (
                    <span className="badge-sky">إثباتك وصل</span>
                  ) : request.decision_note ? (
                    <span className="badge-danger">الطلب اترفض</span>
                  ) : (
                    <span className="badge-warning">مستني التفعيل</span>
                  )}
                </div>

                {settled ? (
                  <div className="mt-3 space-y-0.5 text-xs leading-6 text-ink-muted">
                    <p>الاشتراك اتفعّل من إدارة المنصة</p>
                    {request.settled_at ? <p>{formatDateAr(request.settled_at)}</p> : null}
                  </div>
                ) : proofSent ? (
                  <div className="mt-3 space-y-0.5 text-xs leading-6 text-ink-muted">
                    <p>طلبك اتسجل ومستني تفعيل المنصة</p>
                    {request.proof_uploaded_at ? <p>{formatDateAr(request.proof_uploaded_at)}</p> : null}
                  </div>
                ) : null}

                {!settled && !proofSent && request.decision_note ? (
                  <div className="mt-3 rounded-xl border border-danger-100 bg-danger-50 px-3 py-2.5">
                    <p className="text-xs font-bold text-danger-700">الطلب اترفض</p>
                    <p className="mt-1 text-xs leading-6 text-ink-soft">{request.decision_note}</p>
                    <p className="mt-1 text-[11px] leading-6 text-ink-muted">
                      كلّمنا على واتساب لو محتاج تراجع الطلب.
                    </p>
                  </div>
                ) : null}

                {!settled ? (
                  <div className="mt-3 rounded-xl border border-line bg-surface-muted px-3 py-3">
                    <p className="text-xs leading-6 text-ink-soft">
                      الاشتراك بيتفق عليه مع المنصة على واتساب، والتفعيل من لوحة الإدارة. مفيش رقم تحويل
                      ولا دفع على الموقع.
                    </p>
                    <a
                      href={activationHref({
                        kind: "student",
                        name: student.fullName,
                        state: proofSent ? "الطلب مستني مراجعة" : "مستني التفعيل",
                        priceSentence: priceSentence("student", null),
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-pill bg-whatsapp px-4 py-2 text-sm font-bold text-white shadow-pop hover:bg-whatsapp-hover"
                    >
                      <MessageCircle size={16} aria-hidden="true" />
                      اشترك — كلّمنا على واتساب
                    </a>
                  </div>
                ) : null}

              </section>
            );
          })}
        </div>
      ) : (
        <div className="card mt-5 px-4 py-12 text-center">
          <p className="text-2xl" aria-hidden="true">
            ✅
          </p>
          <p className="mt-2 text-sm font-semibold text-ink">مفيش مبلغ مطلوب منك دلوقتي</p>
          <p className="mt-1 text-caption text-ink-muted">أول ما يوصلك طلب من المدرس هيظهر هنا.</p>
        </div>
      )}

      <Link
        href="/student/today"
        className="tap mt-6 gap-2 text-sm font-semibold text-sky-700 hover:underline"
      >
        <ArrowRight size={16} aria-hidden="true" />
        رجوع للنهاردة
      </Link>
    </main>
  );
}
