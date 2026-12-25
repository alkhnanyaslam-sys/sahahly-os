import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatDateAr, formatEGP, formatMonthLabel, formatNumber } from "@/lib/utils";
import StudentSignOut from "@/components/student/StudentSignOut";
import { activationHref } from "@/lib/wa-link";
import { priceSentence } from "@/lib/pricing";
import WhatsAppAction from "@/components/dashboard/WhatsAppAction";
import { studentDraft } from "@/lib/whatsapp-link";
import StudentSections from "@/components/student/StudentSections";
import { PageHeader, PageShell } from "@/components/student/StudentUI";
import { CreditCard } from "lucide-react";
import { subscriptionPriceSentence, trialSentence, trialState } from "@/lib/student-trial";
import { getPlatformSettings } from "@/lib/platform-settings";
import DemoIcon from "@/components/student/DemoIcon";
import { PricingQuick } from "@/components/student/DemoBodies";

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
  const settings = await getPlatformSettings();
  const trial = trialState(student.createdAt, new Date(), settings.trialDays);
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
    <PageShell>
      <PricingQuick />
      <StudentSections variant="bar" />
      <PageHeader
          icon={CreditCard} demoIcon="wallet"
          tone="teal"
          title="المدفوعات"
          description="سجل فواتيرك ومدفوعاتك."
          className="mt-5"
        />
      {requests.length ? (
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr><th>الوصف</th><th>التاريخ</th><th>المبلغ</th><th>الحالة</th><th></th></tr>
            </thead>
            <tbody>
              {requests.map((request) => {
                const settled = Boolean(request.settled_at);
                const proofSent = Boolean(request.proof_uploaded_at);
                return (
                  <tr key={request.id}>
                    <td><b>{formatMonthLabel(request.month)}</b></td>
                    <td className="num">{request.requested_at ? formatDateAr(request.requested_at) : "—"}</td>
                    <td className="num"><b>{formatEGP(Number(request.amount ?? 0))}</b></td>
                    <td>
                      <span className={`pill ${settled ? "green" : proofSent ? "teal" : request.decision_note ? "rose" : "amber"}`}>
                        {settled ? "مدفوع" : proofSent ? "إثباتك وصل" : request.decision_note ? "اترفض" : "مستني التفعيل"}
                      </span>
                    </td>
                    <td>
                      <Link href="/student/billing" className="ghost-btn" style={{ textDecoration: "none" }}>
                        الفاتورة
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="small muted mt">
        التفعيل والدفع حاليًا يدويًا عبر واتساب — ابعتلنا صورة التحويل وهنفعّلك فورًا.
      </p>
      <div className={`${trial.expired ? "alert-warning" : "alert-info"}`} style={{ marginTop: "1rem" }}>
        <p style={{ fontWeight: 600 }}>{trialSentence(trial)}</p>
        <p className="small">{subscriptionPriceSentence(settings.currency)}</p>
      </div>
      <p className="card-sub" style={{ marginTop: "1rem" }}>
        الاشتراك للمنصة، مش للمدرس: سجّل طلب التفعيل من{" "}
        <Link href="/student/billing">صفحة اشتراكي</Link> وهيفتح واتساب
        برسالة جاهزة فيها رقم الطلب، والمنصة بتفعّل حسابك بعد تأكيد الدفع. مفيش بوابة دفع على
        الموقع، ومفيش سحب تلقائي، ومفيش بيانات كارت.
      </p>

      {/* الزر ده ثابت لكل طالب، مش جوه قايمة طلبات المدرس:
          الطالب اللي لسه معندوش طلب دفع كان ملوش أي طريقة يشترك من الصفحة دي. */}
      <section className="card mt" id="x-proof">
        <h3>
          <DemoIcon name="wallet" /> إثبات الدفع واعتماد الاشتراك — من مكان واحد
        </h3>
        <p className="card-sub">
          ارفع صورة التحويل على طلبك في صفحة اشتراكي (أو ابعتها واتساب)، والإدارة تعتمد التفعيل من عندها.
        </p>
        <p style={{ fontWeight: 700, marginTop: ".8rem" }}>عايز تفعّل اشتراكك؟</p>
        <p className="card-sub">
          ابعتلنا على واتساب برسالة جاهزة فيها اسمك وحالة حسابك، وهنفعّلك على طول.
        </p>
        <a
          href={activationHref({
            kind: "student",
            name: student.fullName,
            state: trial.expired ? "التجربة خلصت" : trialSentence(trial),
            priceSentence: priceSentence("student", null, settings.currency),
          })}
          target="_blank"
          rel="noopener noreferrer"
          className="btn teal" style={{ marginTop: ".8rem", textDecoration: "none" }}
        >
          <MessageCircle size={16} aria-hidden="true" />
          اشترك — كلّمنا على واتساب
        </a>
      </section>

      {requests.length ? (
        <div className="grid" style={{ gap: ".9rem", marginTop: "1rem" }}>
          {requests.map((request) => {
            const settled = Boolean(request.settled_at);
            const proofSent = Boolean(request.proof_uploaded_at);
            const transfer = transferByTeacher.get(request.teacher_id);
            const code = codeByStudent.get(request.student_id) ?? "";

            return (
              <section key={request.id} className="card">
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: ".8rem" }}>
                  <div>
                    <h3>{formatMonthLabel(request.month)}</h3>
                    <p className="disp num" style={{ fontSize: "1.4rem", fontWeight: 800 }}>{formatEGP(Number(request.amount ?? 0))}</p>
                    {request.requested_note ? (
                      <p className="card-sub">{request.requested_note}</p>
                    ) : null}
                  </div>
                  {settled ? (
                    <span className="pill green">
                      الفلوس وصلت
                    </span>
                  ) : proofSent ? (
                    <span className="pill teal">إثباتك وصل</span>
                  ) : request.decision_note ? (
                    <span className="pill rose">الطلب اترفض</span>
                  ) : (
                    <span className="pill amber">مستني التفعيل</span>
                  )}
                </div>

                {settled ? (
                  <div className="small muted" style={{ marginTop: ".7rem" }}>
                    <p>الاشتراك اتفعّل من إدارة المنصة</p>
                    {request.settled_at ? <p>{formatDateAr(request.settled_at)}</p> : null}
                  </div>
                ) : proofSent ? (
                  <div className="small muted" style={{ marginTop: ".7rem" }}>
                    <p>طلبك اتسجل ومستني تفعيل المنصة</p>
                    {request.proof_uploaded_at ? <p>{formatDateAr(request.proof_uploaded_at)}</p> : null}
                  </div>
                ) : null}

                {!settled && !proofSent && request.decision_note ? (
                  <div className="warn-strip" style={{ marginTop: ".8rem" }}>
                    <b>الطلب اترفض</b>
                    <p>{request.decision_note}</p>
                    <p className="tiny muted">
                      كلّمنا على واتساب لو محتاج تراجع الطلب.
                    </p>
                  </div>
                ) : null}

                {!settled ? (
                  <div style={{ marginTop: ".8rem" }}>
                    <p className="card-sub">
                      الاشتراك بيتفق عليه مع المنصة على واتساب، والتفعيل من لوحة الإدارة. مفيش رقم تحويل
                      ولا دفع على الموقع.
                    </p>
                    <a
                      href={activationHref({
                        kind: "student",
                        name: student.fullName,
                        state: proofSent ? "الطلب مستني مراجعة" : "مستني التفعيل",
                        priceSentence: priceSentence("student", null, settings.currency),
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn teal" style={{ marginTop: ".8rem", textDecoration: "none" }}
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
        <section className="card mt">
          <div className="empty">
            <span className="eic" aria-hidden="true"><DemoIcon name="wallet" /></span>
            <b>مفيش مبلغ مطلوب منك دلوقتي</b>
            <p className="small">أول ما يوصلك طلب من المدرس هيظهر هنا.</p>
          </div>
        </section>
      )}

      <Link href="/student/today" className="btn line mt" style={{ textDecoration: "none", display: "inline-flex" }}>
        رجوع للنهاردة
      </Link>
    </PageShell>
  );
}
