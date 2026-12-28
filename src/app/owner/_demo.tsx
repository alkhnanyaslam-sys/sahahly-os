import Link from "next/link";
import DemoIcon, { type DemoIconName } from "@/components/owner/DemoIcon";
import { OwnerFilter } from "./_filter";

/**
 * أجسام شاشات المالك منقولة حرفيًا من الديمو المعتمد
 * (xOwnerHead / xRows / xPill / x-metrics / x-quick في index.html)،
 * والبيانات الحقيقية بس هي اللي بتحل محل محاكاة الديمو.
 */

export function OwnerHead({
  title,
  sub,
  icon: Icon,
  extra,
  filter = true,
  back = true,
}: {
  title: string;
  sub?: string;
  icon?: DemoIconName;
  extra?: React.ReactNode;
  filter?: boolean;
  /** رجوع صريح للنظرة العامة في كل قسم (سجل التعديلات 20)؛ الرئيسية والصفحات الفرعية اللي عندها رجوعها الخاص بتقفله. */
  back?: boolean;
}) {
  return (
    <>
      {back ? (
        <Link href="/owner" className="nz-back-bar">
          <DemoIcon name="arrow" size={16} className="-scale-x-100" />
          رجوع للنظرة العامة
        </Link>
      ) : null}
      <div className="nz-page-head">
      <div className="min-w-0">
        <h1>
          {title}
          {Icon ? <DemoIcon name={Icon} size={26} /> : null}
        </h1>
        {sub ? <p>{sub}</p> : null}
      </div>
      <div className="sp">
        {filter ? <OwnerFilter /> : null}
        {extra}
      </div>
      </div>
    </>
  );
}

/** xPill في الديمو: لون الحالة من نصها. */
export function StatusPill({ status }: { status: string }) {
  const color = /نشط|مفع|منشور|معروض|معتمد|مكتمل|جاهز|مفتوح|تم/.test(status)
    ? "green"
    : /موقوف|محجوب|مغلق|مرفوض/.test(status)
      ? "rose"
      : "amber";
  return <span className={`nz-x-pill ${color}`}>{status}</span>;
}

export type OwnerRow = {
  key: string;
  title: React.ReactNode;
  meta?: React.ReactNode;
  status?: string;
  actions?: React.ReactNode;
  icon?: DemoIconName;
  iconBg?: string;
  iconColor?: string;
  searchText?: string;
};

/** xRows في الديمو: صفوف .rows/.row-item مع حالة وأزرار في الطرف. */
export function OwnerRows({
  rows,
  emptyText = "مفيش نتائج مطابقة. جرّب كلمة تانية أو امسح الفلتر.",
}: {
  rows: OwnerRow[];
  emptyText?: string;
}) {
  if (!rows.length) {
    return (
      <div className="nz-x-empty">
        <span className="eic">
          <DemoIcon name="search" size={40} />
        </span>
        {emptyText}
      </div>
    );
  }
  return (
    <div className="nz-x-rows">
      {rows.map((row) => (
        <div
          key={row.key}
          className="nz-x-row"
          data-txt={(
            row.searchText ??
            `${typeof row.title === "string" ? row.title : ""} ${typeof row.meta === "string" ? row.meta : ""} ${row.status ?? ""}`
          ).toLowerCase()}
        >
          {row.icon ? (
            <span
              className="ric"
              style={{ background: row.iconBg, color: row.iconColor }}
            >
              <DemoIcon name={row.icon} size={20} />
            </span>
          ) : null}
          <div style={{ flex: 1, minWidth: 180 }}>
            <b>{row.title}</b>
            {row.meta ? <span className="sub">{row.meta}</span> : null}
          </div>
          {row.status || row.actions ? (
            <span className="end">
              {row.status ? <StatusPill status={row.status} /> : null}
              {row.actions}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function OwnerCard({
  title,
  icon: Icon,
  sub,
  action,
  className = "",
  children,
}: {
  title?: string;
  icon?: DemoIconName;
  sub?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`nz-x-card ${className}`}>
      {title ? (
        <h3>
          {Icon ? <DemoIcon name={Icon} size={20} /> : null}
          {title}
          {action ? <span className="ms-auto">{action}</span> : null}
        </h3>
      ) : null}
      {sub ? <p className="card-sub">{sub}</p> : null}
      {children}
    </section>
  );
}

export function Metric({
  label,
  value,
  detail,
  href,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <span className="k">{label}</span>
      <div className="v">{value}</div>
      {detail ? <span className="d">{detail}</span> : null}
    </>
  );
  return href ? (
    <Link href={href} className="nz-x-metric">
      {body}
    </Link>
  ) : (
    <div className="nz-x-metric">{body}</div>
  );
}
