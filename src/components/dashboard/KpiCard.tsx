import DemoIcon from "@/components/dashboard/DemoIcon";
import { StatusPill, TONE_SOLID, type TeacherIcon, type TeacherTone } from "@/components/dashboard/TeacherUI";

export type KpiState = "ok" | "wait" | "quiet";

/**
 * مقياس الديمو حرفيًا (.nz-metric): بلاطة m-ic ملوّنة صلبة، تسمية k،
 * الرقم v بخط Rubik، شرح d، وحبة حالة — نفس جسم مقاييس الرئيسية.
 */
export default function KpiCard({
  icon,
  label,
  value,
  caption,
  state,
  stateLabel,
  tone = "blue",
}: {
  icon: TeacherIcon;
  label: string;
  value: string;
  caption?: string;
  state?: KpiState;
  stateLabel?: string;
  tone?: TeacherTone;
}) {
  return (
    <article className="nz-metric" style={{ border: "1px solid light-dark(#e2e8f4,#263453)" }}>
      <span className="m-ic" style={{ background: TONE_SOLID[tone] }} aria-hidden="true">
        <DemoIcon name={icon} size={24} />
      </span>
      <span className="k">{label}</span>
      <div className="v tabular-nums">{value}</div>
      {caption ? <span className="d">{caption}</span> : null}
      {state && stateLabel ? (
        <div className="mt-2">
          <StatusPill tone={state === "ok" ? "success" : state === "wait" ? "amber" : "quiet"}>{stateLabel}</StatusPill>
        </div>
      ) : null}
    </article>
  );
}
