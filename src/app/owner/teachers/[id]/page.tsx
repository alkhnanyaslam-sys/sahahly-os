import type { Metadata } from "next";
import DemoIcon from "@/components/owner/DemoIcon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerTimeout } from "@/lib/owner-center";
import {
  countTable,
  isUuid,
  PAYMENT_LABELS,
  SUBSCRIPTION_LABELS,
  table,
  TEACHER_PLAN_LABELS,
  type TeacherRow,
} from "@/lib/owner-people";
import { entitlementState, type EntitlementRow } from "@/lib/entitlements";
import { Stat, Tone } from "@/components/owner/ui";
import { OwnerHead } from "../../_demo";
import { AdminNoteForm, EntitlementActions, TeacherEditForm } from "@/components/owner/people/actions";
import { formatDateAr, formatEGP, formatNumber } from "@/lib/utils";
import TeacherPromoSettings, { type PromoPlanDefault } from "@/components/owner/TeacherPromoSettings";
import { teacherPromoProfile } from "@/lib/growth-server";
import { billingPlans } from "@/lib/billing-server";
import { planKeyForPlan } from "@/lib/growth";

export const metadata: Metadata = { title: "تفاصيل مدرس" };
export const dynamic = "force-dynamic";

export default async function OwnerTeacherDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await requireAdminScope("users.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { data: teacherData } = await table("teachers")
    .select("id, name, subject, phone, plan, subscription_status, is_suspended, trial_ends_at, created_at")
    .eq("id", id)
    .abortSignal(ownerTimeout())
    .maybeSingle();
  if (!teacherData) notFound();
  const teacher = teacherData as TeacherRow;

  // البريد من Auth فقط (مش موجود في جدول teachers) — قراءة حذرة بدون أسرار.
  let email: string | null = null;
  try {
    const { data } = await createAdminClient().auth.admin.getUserById(id);
    email = data.user?.email ?? null;
  } catch {
    email = null;
  }

  const [entitlementRes, studentsRes, groupsRes, paymentsRes, assessments, submissions, notesRes, studentsTotal, activeStudents] =
    await Promise.all([
      table("account_entitlements")
        .select("id, kind, subject_id, status, ends_at, note, updated_at, full_access, granted_by")
        .eq("kind", "teacher")
        .eq("subject_id", id)
        .abortSignal(ownerTimeout())
        .maybeSingle(),
      table("students")
        .select("id, name, student_code, is_active, created_at")
        .eq("teacher_id", id)
        .order("created_at", { ascending: false })
        .limit(20)
        .abortSignal(ownerTimeout()),
      table("groups")
        .select("id, name, grade_level, created_at")
        .eq("teacher_id", id)
        .order("created_at", { ascending: false })
        .limit(50)
        .abortSignal(ownerTimeout()),
      table("payments")
        .select("id, student_id, month, amount, status, paid_at")
        .eq("teacher_id", id)
        .order("month", { ascending: false })
        .limit(20)
        .abortSignal(ownerTimeout()),
      countTable("assessments", (q) => q.eq("teacher_id", id)),
      (async () => {
        try {
          const { count } = await table("submissions")
            .select("id, assessments!inner(teacher_id)", { count: "exact", head: true })
            .eq("assessments.teacher_id", id)
            .abortSignal(ownerTimeout());
          return count ?? 0;
        } catch {
          return 0;
        }
      })(),
      table("admin_audit_log")
        .select("id, action, outcome, details, created_at")
        .eq("entity_id", id)
        .order("created_at", { ascending: false })
        .limit(10)
        .abortSignal(ownerTimeout()),
      countTable("students", (q) => q.eq("teacher_id", id)),
      countTable("students", (q) => q.eq("teacher_id", id).eq("is_active", true)),
    ]);

  const entitlement = (entitlementRes.data ?? null) as EntitlementRow | null;
  const state = entitlementState(entitlement);
  const students = (studentsRes.data ?? []) as { id: string; name: string; student_code: string | null; is_active: boolean; created_at: string }[];
  const groups = (groupsRes.data ?? []) as { id: string; name: string; grade_level: string | null }[];
  const payments = (paymentsRes.data ?? []) as { id: string; student_id: string; month: string; amount: number; status: string; paid_at: string | null }[];
  const paidSum = payments.filter((p) => p.status === "paid").reduce((s, p) => s + Number(p.amount || 0), 0);
  const notes = (notesRes.data ?? []) as { id: string; action: string; details: { note?: string } | null; created_at: string }[];

  // إعدادات برومو المدرس للمالك (superadmin) فقط — باقي الأدوار
  // الإدارية لا تراها ولا تقدر تحفظها (الحارس في مسار API كمان).
  const promoProfile = admin.role === "owner" ? await teacherPromoProfile(id) : null;
  const promoDefaults: PromoPlanDefault[] = [];
  if (promoProfile) {
    const { plans } = await billingPlans("student");
    const seen = new Set<string>();
    for (const plan of plans) {
      const planKey = planKeyForPlan(plan.code, plan.duration_days);
      if (!planKey || plan.price_amount <= 0 || seen.has(planKey)) continue;
      seen.add(planKey);
      promoDefaults.push({
        plan_key: planKey,
        code: plan.code,
        duration_days: plan.duration_days,
        list_amount: plan.price_amount,
        promo_price_amount: plan.promo_price_amount ?? null,
        commission_amount: plan.commission_amount ?? null,
      });
    }
  }

  return (
    <main className="space-y-4">
      <Link href="/owner/teachers" className="nz-x-ghost">
        <DemoIcon name="arrow" className="h-4 w-4" /> رجوع للمدرسين
      </Link>
      <OwnerHead back={false} title={teacher.name} sub={`${teacher.subject ?? "بدون مادة"} · سجّل ${formatDateAr(teacher.created_at)}`}extra={<>
        {teacher.is_suspended ? <Tone tone="danger">الحساب موقوف</Tone> : null}
        <Tone tone="brand">باقة {TEACHER_PLAN_LABELS[teacher.plan] ?? teacher.plan}</Tone>
        <Tone tone={teacher.subscription_status === "active" ? "success" : teacher.subscription_status === "trial" ? "warning" : "quiet"}>
          اشتراك {SUBSCRIPTION_LABELS[teacher.subscription_status] ?? teacher.subscription_status}
        </Tone>
      </>} />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="طلابه" value={studentsTotal} detail={`${formatNumber(activeStudents)} نشط`} />
        <Stat label="مجموعات" value={groups.length} />
        <Stat label="تقييمات" value={assessments} detail={`${formatNumber(submissions)} تسليم`} />
        <Stat label="مدفوعات مسجلة (آخر 20)" value={formatEGP(paidSum)} detail="مجموع المدفوع منها فقط" />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <article className="nz-x-card nz-x-mb">
          <h2 className="text-lg font-extrabold nz-x-ink">بيانات الحساب</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="nz-x-muted">البريد</dt><dd dir="ltr" className="text-left font-bold">{email ?? "غير متاح"}</dd></div>
            <div><dt className="nz-x-muted">الهاتف</dt><dd dir="ltr" className="text-left font-bold tabular-nums">{teacher.phone ?? "—"}</dd></div>
            <div><dt className="nz-x-muted">نهاية التجربة</dt><dd className="font-bold">{teacher.trial_ends_at ? formatDateAr(teacher.trial_ends_at) : "—"}</dd></div>
            <div><dt className="nz-x-muted">المعرف</dt><dd dir="ltr" className="break-all text-left text-xs">{teacher.id}</dd></div>
          </dl>
          <TeacherEditForm
            id={teacher.id}
            name={teacher.name}
            subject={teacher.subject}
            phone={teacher.phone}
            plan={teacher.plan}
            subscriptionStatus={teacher.subscription_status}
            isSuspended={teacher.is_suspended}
          />
        </article>

        <article className="nz-x-card nz-x-mb">
          <h2 className="text-lg font-extrabold nz-x-ink">التفعيل والاستحقاق</h2>
          <p className="text-sm nz-x-muted">
            الحالة: <strong className="nz-x-ink">{state.label}</strong>
            {entitlement?.ends_at ? <> · ينتهي {formatDateAr(entitlement.ends_at)}</> : null}
            {entitlement?.full_access ? <> · <Tone tone="brand">وصول كامل</Tone></> : null}
          </p>
          <EntitlementActions
            kind="teacher"
            subjectId={teacher.id}
            fullAccess={entitlement?.full_access === true}
            stopped={entitlement?.status === "stopped"}
          />
          <hr className="nz-x-line" />
          <AdminNoteForm url={`/api/owner/teachers/${teacher.id}`} entityLabel="المدرس" />
          {notes.length ? (
            <ul className="space-y-2 text-sm">
              {notes.map((n) => (
                <li key={n.id} className="rounded-lg nz-x-bg-muted p-3">
                  <span className="font-bold nz-x-ink">{n.details?.note ?? n.action}</span>
                  <span className="block text-xs nz-x-muted">{n.action} · {formatDateAr(n.created_at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm nz-x-muted">مفيش ملاحظات أو إجراءات مسجلة على الحساب ده لسه.</p>
          )}
        </article>
      </section>

      {promoProfile ? (
        <TeacherPromoSettings
          teacherId={teacher.id}
          code={promoProfile.code?.code ?? null}
          isActive={promoProfile.code?.is_active ?? true}
          validFrom={promoProfile.code?.valid_from ?? null}
          validUntil={promoProfile.code?.valid_until ?? null}
          usageLimit={promoProfile.code?.usage_limit ?? null}
          usageCount={promoProfile.usageCount}
          settings={promoProfile.settings}
          defaults={promoDefaults}
        />
      ) : null}

      <section className="grid gap-6 lg:grid-cols-3">
        <article className="nz-x-card nz-x-mb">
          <h2 className="mb-3 text-lg font-extrabold nz-x-ink">أحدث طلابه</h2>
          {students.length ? (
            <ul className="space-y-2 text-sm">
              {students.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span className="font-bold nz-x-ink">{s.name}</span>
                  <Tone tone={s.is_active ? "success" : "quiet"}>{s.is_active ? "نشط" : "موقوف"}</Tone>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm nz-x-muted">لسه مفيش طلاب.</p>}
          <Link href={`/owner/students?tab=center&q=${encodeURIComponent(teacher.name)}`} className="nz-x-ghost mt-3">كل طلاب السناتر</Link>
        </article>
        <article className="nz-x-card nz-x-mb">
          <h2 className="mb-3 text-lg font-extrabold nz-x-ink">المجموعات</h2>
          {groups.length ? (
            <ul className="space-y-2 text-sm">
              {groups.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-2">
                  <span className="font-bold nz-x-ink">{g.name}</span>
                  <span className="nz-x-muted">{g.grade_level ?? ""}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm nz-x-muted">لسه مفيش مجموعات.</p>}
        </article>
        <article className="nz-x-card nz-x-mb">
          <h2 className="mb-3 text-lg font-extrabold nz-x-ink">أحدث مدفوعات طلابه</h2>
          {payments.length ? (
            <ul className="space-y-2 text-sm">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2">
                  <span className="tabular-nums">{p.month} · {formatEGP(Number(p.amount || 0))}</span>
                  <Tone tone={p.status === "paid" ? "success" : p.status === "partial" ? "warning" : "quiet"}>
                    {PAYMENT_LABELS[p.status] ?? p.status}
                  </Tone>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm nz-x-muted">مفيش مدفوعات مسجلة.</p>}
          <Link href={`/owner/payments?teacher=${teacher.id}`} className="nz-x-ghost mt-3">كل مدفوعاته</Link>
        </article>
      </section>
    </main>
  );
}
