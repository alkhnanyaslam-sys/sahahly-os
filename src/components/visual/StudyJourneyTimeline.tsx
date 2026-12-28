import Link from "next/link";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";
import "./visual.css";

export type JourneyStepState = "done" | "current" | "upcoming" | "missed";

export interface JourneyStep {
  state: JourneyStepState;
  title: string;
  sub?: string;
  icon: DemoIconName;
  href?: string;
  actionLabel?: string;
}

const STATE_LABEL: Record<JourneyStepState, string> = {
  done: "تمت",
  current: "دلوقتي",
  upcoming: "قادمة",
  missed: "عدّت",
};

/**
 * خط زمني رحلة المذاكرة: خطوات مبنية من تقدم الطالب الحقيقي فقط
 * (خطة الأسبوع ونشاطه الفعلي وآخر نتائجه) بحالات منجزة/حالية/قادمة.
 * اليوم اللي عدّى من غير نشاط مسجل يظهر «عدّت» بصراحة، مش «تمت».
 */
export default function StudyJourneyTimeline({
  title,
  sub,
  steps,
  emptyText,
  emptyHref,
  emptyAction,
}: {
  title: string;
  sub: string;
  steps: JourneyStep[];
  emptyText: string;
  emptyHref: string;
  emptyAction: string;
}) {
  return (
    <section className="card" aria-label={title} style={{ marginBottom: "1rem" }}>
      <div className="card-head">
        <div>
          <h3>{title}</h3>
          <p className="card-sub">{sub}</p>
        </div>
      </div>

      {steps.length ? (
        <div className="nz-v2-tl">
          {steps.map((step, i) => (
            <div className={`step ${step.state}`} key={i}>
              <span className="node" aria-hidden="true">
                <DemoIcon name={step.state === "done" ? "check" : step.icon} size={16} />
              </span>
              <div className="body">
                <b>{step.title}</b>
                {step.sub ? <span>{step.sub}</span> : null}
                {step.href && step.state === "current" ? (
                  <Link href={step.href} className="mini-btn solid" style={{ textDecoration: "none", marginTop: ".45rem", display: "inline-flex" }}>
                    {step.actionLabel ?? "كمّل من هنا"} <DemoIcon name="arrow" size={14} />
                  </Link>
                ) : null}
              </div>
              <span className={`tag ${step.state}`}>{STATE_LABEL[step.state]}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="card-sub" style={{ lineHeight: 1.8 }}>
          {emptyText}{" "}
          <Link href={emptyHref} className="link" style={{ fontWeight: 700 }}>
            {emptyAction}
          </Link>
        </p>
      )}
    </section>
  );
}
