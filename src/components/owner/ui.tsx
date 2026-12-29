import Link from "next/link";
import DemoIcon, { type DemoIconName } from "@/components/owner/DemoIcon";
import { formatNumber } from "@/lib/utils";

/**
 * مكتبة واجهة المالك بلغة الديمو المعتمد حرفيًا
 * (.card / .x-metric / .empty / .pill / .x-form في index.html)
 * بكلاسات nz-x-* فقط — مفيش كلاس ولا توكن من الشكل القديم.
 * PageHead الميت اتحذف بالاسم (2026-12-26)؛ رأس الصفحة هو
 * OwnerHead في app/owner/_demo.tsx.
 */

export type OwnerTone = "brand" | "teal" | "violet" | "navy";

/** .x-metric في الديمو: تسمية + قيمة Rubik كبيرة + تفصيل. */
export function Stat({
  label,
  value,
  detail,
  href,
  delta,
}: {
  label: string;
  value: number | string;
  detail?: string;
  href?: string;
  delta?: number | null;
  icon?: DemoIconName;
  tone?: OwnerTone;
}) {
  const body = (
    <>
      <span className="k">{label}</span>
      <div className="v">{typeof value === "number" ? formatNumber(value) : value}</div>
      <span className="d">
        {detail}
        {delta !== undefined && delta !== null ? (
          <>
            {" "}
            ({delta >= 0 ? "+" : ""}
            {formatNumber(delta)}% عن الفترة السابقة)
          </>
        ) : null}
      </span>
    </>
  );
  return href ? (
    <Link href={href} className="nz-x-metric">
      {body}
    </Link>
  ) : (
    <article className="nz-x-metric">{body}</article>
  );
}

/** .card في الديمو: عنوان h3 وشرح card-sub وإجراء في الطرف. */
export function SectionCard({
  title,
  description,
  icon: Icon,
  action,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  icon?: DemoIconName;
  tone?: OwnerTone;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`nz-x-card ${className}`}>
      <h3>
        {Icon ? <DemoIcon name={Icon} size={20} /> : null}
        {title}
        {action ? <span className="ms-auto">{action}</span> : null}
      </h3>
      {description ? <p className="card-sub">{description}</p> : null}
      <div style={{ marginTop: ".8rem" }}>{children}</div>
    </section>
  );
}

/** .empty في الديمو. */
export function EmptyState({
  title,
  description,
  icon: Icon = "doc",
}: {
  title: string;
  description?: string;
  icon?: DemoIconName;
}) {
  return (
    <div className="nz-x-empty">
      <span className="eic">
        <DemoIcon name={Icon} size={40} />
      </span>
      <b style={{ display: "block", color: "var(--x-ink)" }}>{title}</b>
      {description ? <span className="small">{description}</span> : null}
    </div>
  );
}

export function Pagination({
  basePath,
  page,
  pages,
  searchParams,
}: {
  basePath: string;
  page: number;
  pages: number;
  searchParams: Record<string, string | undefined>;
}) {
  if (pages <= 1) return null;
  const link = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams))
      if (value && key !== "page") params.set(key, value);
    params.set("page", String(target));
    return `${basePath}?${params.toString()}`;
  };
  return (
    <nav
      aria-label="ترقيم الصفحات"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: ".8rem",
        marginTop: "1rem",
      }}
    >
      {page > 1 ? (
        <Link className="nz-x-ghost" href={link(page - 1)}>
          السابق
        </Link>
      ) : (
        <span />
      )}
      <span style={{ color: "var(--x-muted)", fontVariantNumeric: "tabular-nums" }}>
        صفحة {formatNumber(page)} من {formatNumber(pages)}
      </span>
      {page < pages ? (
        <Link className="nz-x-ghost" href={link(page + 1)}>
          التالي
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** .pill في الديمو. */
export function Tone({
  tone,
  children,
}: {
  tone: "success" | "warning" | "danger" | "quiet" | "brand" | "teal" | "violet" | "sky";
  children: React.ReactNode;
}) {
  const map = {
    success: "green",
    warning: "amber",
    danger: "rose",
    quiet: "grey",
    brand: "blue",
    sky: "blue",
    teal: "teal",
    violet: "violet",
  } as const;
  return <span className={`nz-x-pill ${map[tone]}`}>{children}</span>;
}

/** نموذج فلترة .x-form داخل .card. */
export function FilterForm({
  action,
  children,
}: {
  action: string;
  children: React.ReactNode;
}) {
  return (
    <form action={action} method="get" className="nz-x-card nz-x-mb">
      <div className="nz-x-form">{children}</div>
      <div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap", marginTop: ".9rem" }}>
        <button type="submit" className="nz-x-btn sm">
          تطبيق
        </button>
        <Link href={action} className="nz-x-ghost">
          مسح الفلتر
        </Link>
      </div>
    </form>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="nz-x-field">
      <label>{label}</label>
      {children}
    </div>
  );
}

/** تبويبات الأقسام المدمجة بأزرار الديمو (btn/ghost-btn). */
export function SectionTabs({
  items,
  active,
}: {
  items: { href: string; label: string }[];
  active: string;
}) {
  return (
    <nav aria-label="أقسام مرتبطة" className="nz-x-quick">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.href === active ? "page" : undefined}
          className={item.href === active ? "nz-x-btn sm" : "nz-x-ghost"}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * أقسام المالك المدمجة (قرار إسلام 2026-12-30: المتكرر يندمج): كل قسم
 * واضح واحد بتبويباته، والروابط القديمة شغالة كتبويبات جواه — مفيش
 * وظيفة محذوفة، بس مفيش قسمين بيأدوا نفس الحاجة في القائمة.
 */
export const OWNER_TABS = {
  overview: [
    { href: "/owner", label: "نظرة عامة" },
    { href: "/owner/analytics", label: "التحليلات" },
  ],
  people: [
    { href: "/owner/users", label: "كل الأشخاص" },
    { href: "/owner/teachers", label: "المدرسون" },
    { href: "/owner/students", label: "الطلاب" },
  ],
  activations: [
    { href: "/owner/activations", label: "التفعيلات" },
    { href: "/owner/billing", label: "طلبات واتساب المعلّقة" },
    { href: "/owner/payments", label: "تحصيلات المدرسين" },
    { href: "/owner/accounts", label: "حسابات السناتر والاستحقاقات" },
  ],
  money: [
    { href: "/owner/revenue", label: "الإيرادات" },
    { href: "/owner/subscriptions", label: "الباقات والأسعار" },
    { href: "/owner/growth", label: "البرومو والعمولات" },
  ],
  curriculum: [
    { href: "/owner/curriculum", label: "المناهج والأنظمة" },
    { href: "/owner/subjects", label: "المواد والصفوف" },
  ],
  quizzes: [
    { href: "/owner/quizzes", label: "الاختبارات" },
    { href: "/owner/results", label: "النتائج" },
  ],
  quality: [
    { href: "/owner/quality", label: "الجودة" },
    { href: "/owner/ingestion", label: "الاستيراد AI" },
  ],
  system: [
    { href: "/owner/settings", label: "الإعدادات" },
    { href: "/owner/roles", label: "الأدوار والصلاحيات" },
    { href: "/owner/jobs", label: "المهام والعمليات" },
    { href: "/owner/backup", label: "النسخ الاحتياطي" },
    { href: "/owner/audit", label: "سجل النشاط" },
    { href: "/owner/security", label: "الأمان" },
  ],
} as const;
