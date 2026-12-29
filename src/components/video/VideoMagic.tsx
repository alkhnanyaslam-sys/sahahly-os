"use client";

import type { MouseEvent, ReactNode } from "react";
import { NumberTicker, ProgressCircle } from "@/components/magic/Magic";
import "@/components/magic/magic.css";
import "./video-magic.css";

/**
 * طبقة Magic UI لقسم الفيديو بنفس روح الديمو المعتمد:
 * عنوان متوهج، بطاقات spotlight، أرقام عدّ، تقدم دائري،
 * شريط متحرك، وخطوات بوابة ضغط متحركة. خفيفة وCSS فقط
 * تقريبًا، وتحترم prefers-reduced-motion.
 */

export function VideoHero({
  eyebrow,
  title,
  glow,
  children,
}: {
  eyebrow: string;
  title: string;
  glow: string;
  children?: ReactNode;
}) {
  return (
    <section className="nz-video-hero nz-magic-spot">
      <span className="nz-video-hero-orb" aria-hidden="true" />
      <p className="nz-video-eyebrow">{eyebrow}</p>
      <h2>
        {title} <span className="nz-magic-glow">{glow}</span>
      </h2>
      {children}
    </section>
  );
}

export function VideoMarquee({ items }: { items: string[] }) {
  const doubled = [...items, ...items];
  return (
    <div className="nz-magic-marquee nz-video-marquee" aria-label="مزايا قسم الفيديو">
      <div className="nz-magic-marquee-track">
        {doubled.map((item, index) => (
          <span key={`${item}-${index}`} className="nz-video-chip">
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export function SpotlightCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const onMove = (event: MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
  };
  return (
    <section className={`nz-video-card nz-magic-spot ${className}`} onMouseMove={onMove}>
      {children}
    </section>
  );
}

export function MagicStat({
  label,
  value,
  suffix = "",
  pct,
}: {
  label: string;
  value: number;
  suffix?: string;
  pct?: number;
}) {
  return (
    <div className="nz-video-stat nz-magic-spot">
      {pct != null && <ProgressCircle pct={pct} label={label} />}
      <div>
        <strong>
          <NumberTicker value={value} suffix={suffix} />
        </strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

export type CompressionStage = 0 | 1 | 2 | 3 | 4;

export function CompressionSteps({
  stage,
  pct,
  detail,
}: {
  stage: CompressionStage;
  pct?: number | null;
  detail?: string;
}) {
  const steps = [
    "اختيار الملف والمجموعة",
    "فحص الجودة والحجم",
    "ضغط 720p بصوت نقي",
    "حماية وعلامة هادية",
    "نشر وإشعار المجموعة",
  ];
  return (
    <div className="nz-video-gate" aria-live="polite">
      <div className="nz-magic-beamline" aria-hidden="true" />
      <ol>
        {steps.map((step, index) => {
          const state = index < stage ? "done" : index === stage ? "active" : "todo";
          return (
            <li key={step} className={state}>
              <span aria-hidden="true">{state === "done" ? "✓" : index + 1}</span>
              <b>{step}</b>
              {state === "active" && pct != null && <em>{Math.round(pct)}٪</em>}
            </li>
          );
        })}
      </ol>
      {detail && <p>{detail}</p>}
      {pct != null && (
        <div className="nz-video-progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
        </div>
      )}
    </div>
  );
}
