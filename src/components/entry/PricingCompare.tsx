import type { ReactNode } from "react";
import { DemoIcon } from "@/components/DemoIcon";
import type { Plan } from "@/lib/plans";
import {
  PLAN_LIMITS,
  STUDENT_LIMITS,
  type StudentLimits,
  type TeacherPlanId,
} from "@/lib/plan-limits";
import { egp } from "@/lib/pricing";
import { currencyLabel } from "@/lib/platform-settings-core";

/**
 * جدول مقارنة الباقات أسفل بطاقات الأسعار.
 *
 * كل رقم هنا بيقرا من نفس مصادر البطاقات والفرض في السيرفر:
 * الأسعار من plans.ts/pricing.ts والحدود من plan-limits.ts، فالجدول
 * مستحيل يختلف عن الكارت أو عن الحد اللي بيتفرض فعليًا. مفيش صف
 * مميزات بـ«موجود/مش موجود» لأن الكود بيفرض حدودًا رقمية بس،
 * والمميزات النصية بتتعرض زي ما هي مكتوبة على كارت كل باقة.
 * عمود الباقة الأكثر طلبًا (popular في plans.ts) مظلّل.
 */

interface Column {
  key: string;
  name: string;
  audience?: string;
  popular?: boolean;
}

interface Row {
  label: string;
  values: ReactNode[];
}

function CompareTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: Column[];
  rows: Row[];
}) {
  if (columns.length < 2) return null;
  return (
    <div className="overflow-x-auto overscroll-x-contain rounded-panel border border-line bg-surface shadow-card">
      <table className="w-full min-w-[42rem] border-collapse text-start">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            <th
              scope="col"
              className="sticky right-0 z-10 min-w-36 bg-surface-muted px-4 py-4 text-start align-bottom text-caption font-bold text-ink-muted sm:px-5"
            >
              وجه المقارنة
            </th>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`min-w-40 px-4 py-4 text-start align-bottom sm:px-5 ${
                  column.popular ? "bg-primary-soft" : "bg-surface-muted"
                }`}
              >
                {column.popular ? (
                  <span className="badge-primary mb-2 px-2.5 py-0.5 text-[11px] font-bold">
                    الأكثر طلباً
                  </span>
                ) : null}
                <span
                  className={`block text-base font-extrabold ${
                    column.popular ? "text-primary-deep" : "text-ink"
                  }`}
                >
                  {column.name}
                </span>
                {column.audience ? (
                  <span className="mt-0.5 block text-caption font-semibold text-ink-muted">
                    {column.audience}
                  </span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-line/70 last:border-b-0">
              <th
                scope="row"
                className="sticky right-0 z-10 bg-surface px-4 py-3.5 text-start align-top text-caption font-bold text-ink sm:px-5"
              >
                {row.label}
              </th>
              {row.values.map((value, index) => (
                <td
                  key={columns[index].key}
                  className={`px-4 py-3.5 align-top text-caption leading-7 text-ink-soft sm:px-5 ${
                    columns[index].popular ? "bg-primary-soft font-semibold text-ink" : ""
                  }`}
                >
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PriceCell({ price, note }: { price: string; note?: string }) {
  return (
    <>
      <span className="font-latin text-lg font-extrabold tracking-tight text-ink">{price}</span>
      {note ? <span className="block text-ink-muted">{note}</span> : null}
    </>
  );
}

/** مميزات الكارت النصية بعد استبعاد سطور الحدود الرقمية اللي ليها صفوف لوحدها. */
function extraFeatures(plan: Plan): string[] {
  return plan.features.filter(
    (feature) =>
      !/طالب نشط|ورقة شهريًا|عدد غير محدود من الطلاب|سعة تصحيح/.test(feature)
  );
}

function teacherTable(plans: Plan[]): { columns: Column[]; rows: Row[] } {
  const columns: Column[] = plans.map((plan) => ({
    key: plan.id,
    name: plan.name,
    audience: plan.audience,
    popular: plan.popular,
  }));
  const limits = plans.map((plan) => PLAN_LIMITS[plan.id as TeacherPlanId]);
  const rows: Row[] = [
    {
      label: "السعر الشهري",
      values: plans.map((plan) => (
        <PriceCell
          key={plan.id}
          price={plan.price}
          note={plan.priceNote}
        />
      )),
    },
    {
      label: "الدفع السنوي",
      values: plans.map((plan) => plan.yearly?.replace(/^أو /, "") ?? "—"),
    },
    {
      label: "طلاب نشطون",
      values: limits.map((limit) =>
        limit.maxActiveStudents === null ? "بلا حد" : `حتى ${egp(limit.maxActiveStudents)} طالب`
      ),
    },
    {
      label: "أوراق تصحيح شهريًا",
      values: limits.map((limit) =>
        limit.maxPapersPerMonth === null
          ? "سعة مفتوحة حسب الاتفاق"
          : `حتى ${egp(limit.maxPapersPerMonth)} ورقة`
      ),
    },
    {
      label: "مساعدون",
      values: limits.map((limit) =>
        limit.maxAssistants === null
          ? "بلا حد"
          : limit.maxAssistants === 1
            ? "حتى مساعد واحد"
            : `حتى ${egp(limit.maxAssistants)} مساعدين`
      ),
    },
    {
      label: "أقصى صفحات لملف PDF واحد",
      values: limits.map((limit) => `${egp(limit.pdfPagesPerFile)} صفحة`),
    },
    {
      label: "شات المدرس",
      values: limits.map((limit) => `${egp(limit.chatPerDay)} يوميًا · ${egp(limit.chatPerMonth)} شهريًا`),
    },
    {
      label: "ملخصات",
      values: limits.map((limit) => `${egp(limit.summariesPerDay)} يوميًا · ${egp(limit.summariesPerMonth)} شهريًا`),
    },
    {
      label: "توليد امتحان / إصلاح سؤال شهريًا",
      values: limits.map((limit) => `${egp(limit.examGenerationsPerMonth)} توليد · ${egp(limit.questionRepairsPerMonth)} إصلاح`),
    },
    {
      label: "تشمل أيضًا",
      values: plans.map((plan) => (
        <ul key={plan.id} className="space-y-1.5">
          {extraFeatures(plan).map((feature) => (
            <li key={feature} className="flex items-start gap-1.5">
              <DemoIcon name="check" size={14} className="mt-1 shrink-0 text-primary" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      )),
    },
  ];
  return { columns, rows };
}

interface StudentColumn extends Column {
  price: string;
  priceNote?: string;
  duration: string;
  limits: StudentLimits;
  review: string;
}

/** نص جدول المراجعة زي ما هو مكتوب في مميزات كل باقة في plans.ts. */
const STUDENT_REVIEW: Record<string, string> = {
  free: `نشط لآخر ${STUDENT_LIMITS.free.mistakesVisible} أخطاء فقط`,
  smart: "جدول المراجعة المتباعد نشط بالكامل لكل المواد",
  camp: "نشط بالكامل + تقارير مستوى أسبوعية",
};

function studentColumns(plans: Plan[], currency: string, term: { price: number; days: number }): StudentColumn[] {
  const unit = currencyLabel(currency);
  const columns: StudentColumn[] = [];
  for (const plan of plans) {
    const limits = STUDENT_LIMITS[plan.id as keyof typeof STUDENT_LIMITS];
    if (!limits) continue;
    columns.push({
      key: plan.id,
      name: plan.name,
      audience: plan.audience,
      popular: plan.popular,
      price: plan.price,
      priceNote: plan.priceNote,
      duration: plan.id === "free" ? "دائمة بحدودها — تتفعّل مرة واحدة لكل حساب" : "شهر",
      limits,
      review: STUDENT_REVIEW[plan.id] ?? "—",
    });
    // باقة الترم: نفس صلاحيات «المذاكرة الذكية» لمدة الترم كله،
    // وبتظهر وبتختفي معاها، وسعرها حي من billing_plans.
    if (plan.id === "smart") {
      columns.push({
        key: "term",
        name: "المذاكرة الذكية — ترم",
        audience: "نفس صلاحيات المذاكرة الذكية لترم كامل",
        price: egp(term.price),
        priceNote: `${unit} للترم كامل`,
        duration: `${term.days} يوم`,
        limits,
        review: STUDENT_REVIEW[plan.id] ?? "—",
      });
    }
  }
  return columns;
}

function studentTable(plans: Plan[], currency: string, term: { price: number; days: number }): { columns: Column[]; rows: Row[] } {
  const columns = studentColumns(plans, currency, term);
  const rows: Row[] = [
    {
      label: "السعر",
      values: columns.map((column) => (
        <PriceCell key={column.key} price={column.price} note={column.priceNote} />
      )),
    },
    { label: "مدة الباقة", values: columns.map((column) => column.duration) },
    {
      label: "ملفات PDF للتلخيص",
      values: columns.map((column) =>
        column.limits.filesLifetime
          ? `${egp(column.limits.filesPerMonth)} فقط (مرة واحدة عند التسجيل)`
          : `حتى ${egp(column.limits.filesPerMonth)} ${column.limits.filesPerMonth > 10 ? "ملف" : "ملفات"} شهريًا`
      ),
    },
    {
      label: "أقصى صفحات للملف الواحد",
      values: columns.map((column) => `${egp(column.limits.pdfPagesPerFile)} صفحة`),
    },
    {
      label: "كويزات من مذكراتك شهريًا",
      values: columns.map((column) => `حتى ${egp(column.limits.quizzesPerMonth)} ${column.limits.quizzesPerMonth > 10 ? "كويز" : "كويزات"}`),
    },
    {
      label: "أسئلة في الكويز الواحد",
      values: columns.map((column) => `${egp(column.limits.questionsPerQuiz)} ${column.limits.questionsPerQuiz > 10 ? "سؤال" : "أسئلة"}`),
    },
    {
      label: "كويزات بنك الأسئلة الجاهزة",
      values: columns.map((column) =>
        column.limits.bankQuizzesPerDay === null
          ? "مفتوحة بلا حدود"
          : `حتى ${egp(column.limits.bankQuizzesPerDay)} كويز يوميًا`
      ),
    },
    {
      label: "جولات أسئلة الامتحان يوميًا",
      values: columns.map((column) =>
        column.limits.examRoundsPerDay === null
          ? "بلا حدود"
          : `حتى ${egp(column.limits.examRoundsPerDay)} جولات`
      ),
    },
    {
      label: "خطط مذاكرة ما قبل الامتحان",
      values: columns.map((column) => {
        if (column.limits.studyPlansPerMonth === null) return "عدد غير محدود";
        if (column.key === "free") return "خطة واحدة تجريبية";
        return `حتى ${egp(column.limits.studyPlansPerMonth)} خطط في الشهر`;
      }),
    },
    {
      label: "مساعد المذاكرة",
      values: columns.map((column) => `${egp(column.limits.assistantPerDay)} يوميًا · ${egp(column.limits.assistantPerMonth)} شهريًا`),
    },
    {
      label: "ملخصات",
      values: columns.map((column) => `${egp(column.limits.summariesPerDay)} يوميًا · ${egp(column.limits.summariesPerMonth)} شهريًا`),
    },
    { label: "جدول المراجعة", values: columns.map((column) => column.review) },
  ];
  return { columns, rows };
}

export default function PricingCompare({
  teacherPlans,
  studentPlans,
  currency = "EGP",
  term = { price: 0, days: 180 },
}: {
  teacherPlans: Plan[];
  studentPlans: Plan[];
  currency?: string;
  term?: { price: number; days: number };
}) {
  const teachers = teacherTable(teacherPlans);
  const students = studentTable(studentPlans, currency, term);
  if (teachers.columns.length < 2 && students.columns.length < 2) return null;

  return (
    <section id="pricing-compare" className="scroll-mt-24 border-b border-line/70">
      <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">مقارنة الباقات</p>
          <h2 className="title mt-3">قارن الباقات جنب بعض</h2>
          <p className="mt-3 text-body text-ink-soft">
            نفس الأسعار والحدود اللي على البطاقات فوق، وهي نفس الحدود اللي بتتفرض في التطبيق.
            العمود المظلّل هو الباقة الأكثر طلباً.
          </p>
        </div>

        {teachers.columns.length >= 2 ? (
          <div className="mt-10">
            <h3 className="mb-4 text-lg font-extrabold text-ink">باقات المدرسين</h3>
            <CompareTable
              caption="جدول مقارنة باقات المدرسين: الأسعار والحدود والمميزات"
              columns={teachers.columns}
              rows={teachers.rows}
            />
          </div>
        ) : null}

        {students.columns.length >= 2 ? (
          <div className="mt-10">
            <h3 className="mb-4 text-lg font-extrabold text-ink">باقات الطلاب</h3>
            <CompareTable
              caption="جدول مقارنة باقات الطلاب: الأسعار والحدود والمميزات"
              columns={students.columns}
              rows={students.rows}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
