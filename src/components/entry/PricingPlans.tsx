"use client";

import "@/components/magic/magic.css";
import Link from "next/link";
import { motion, type Variants } from "framer-motion";
import { proVideoWhatsAppHref, whatsappHref } from "@/lib/wa-link";
import type { Plan } from "@/lib/plans";
import { DemoIcon } from "@/components/DemoIcon";

const reveal: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

function resolveHref(plan: Plan): string {
  if (plan.cta.href === "whatsapp-teacher") return whatsappHref("teacher");
  if (plan.cta.href === "whatsapp-student") return whatsappHref("student");
  if (plan.cta.href === "whatsapp-pro-video") return proVideoWhatsAppHref();
  return plan.cta.href;
}

export default function PricingPlans({
  id,
  eyebrow,
  title,
  subtitle,
  plans,
  note,
  tone,
  muted = false,
  initial = "hidden",
  footerLink,
}: {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  plans: Plan[];
  note?: string;
  tone: "teacher" | "student";
  muted?: boolean;
  initial?: string;
  footerLink?: { label: string; href: string };
}) {
  return (
    <section
      id={id}
      className={`scroll-mt-24 ${muted ? "border-y border-line bg-surface-muted" : "border-b border-line/70"}`}
    >
      <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
        <motion.div
          className="mx-auto max-w-2xl text-center"
          initial={initial}
          whileInView="visible"
          viewport={{ once: true, amount: 0.4 }}
          variants={reveal}
        >
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="title mt-3">{title}</h2>
          <p className="mt-3 text-body text-ink-soft">{subtitle}</p>
        </motion.div>

        <div className="mt-8 grid items-stretch gap-4 lg:grid-cols-3">
          {plans.map((plan) => (
            <motion.article
              key={plan.id}
              initial={initial}
              whileInView="visible"
              viewport={{ once: true, amount: 0.15 }}
              variants={reveal}
              className={
                plan.popular
                  ? "panel nz-magic-beam relative flex flex-col border-primary-soft p-6 ring-1 ring-[var(--primary)] sm:p-8"
                  : "card relative flex flex-col p-6 sm:p-8"
              }
            >
              {plan.popular ? (
                <span className="badge-primary absolute -top-3 right-6 px-3 py-1 text-[11px] font-bold">
                  الأكثر طلباً
                </span>
              ) : null}

              <h3 className="text-lg font-extrabold text-ink">{plan.name}</h3>
              <p className="mt-1 text-caption font-semibold text-ink-muted">{plan.audience}</p>

              <p className="mt-4 flex flex-wrap items-baseline gap-1.5">
                <span className="font-latin text-3xl font-extrabold tracking-tight text-ink">
                  {plan.price}
                </span>
                {plan.priceNote ? (
                  <span className="text-caption font-semibold text-ink-muted">{plan.priceNote}</span>
                ) : null}
              </p>
              {plan.yearly ? (
                <p className="mt-1.5 text-caption text-ink-muted">{plan.yearly}</p>
              ) : null}
              {plan.limits ? (
                <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-control bg-primary-soft px-2.5 py-1 text-caption font-semibold text-primary-deep">
                  {plan.limits}
                </p>
              ) : null}

              <p className="mt-4 border-t border-line pt-4 text-caption leading-7 text-ink-soft">
                {plan.pitch}
              </p>

              <ul className="mt-4 flex-1 space-y-2.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-caption leading-7 text-ink-soft">
                    <DemoIcon name="check" size={15} className="mt-1 shrink-0 text-primary" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              {plan.cta.external ? (
                <a
                  href={resolveHref(plan)}
                  className={`relative z-10 ${
                    plan.popular
                      ? "btn-primary mt-6 w-full justify-center px-5 py-3 text-sm"
                      : tone === "student"
                        ? "btn-student mt-6 w-full justify-center px-5 py-3 text-sm"
                        : "btn-secondary mt-6 w-full justify-center px-5 py-3 text-sm"
                  }`}
                >
                  {plan.cta.label}
                  <DemoIcon name="arrow" size={16} />
                </a>
              ) : (
                <Link
                  href={resolveHref(plan)}
                  className={`relative z-10 ${
                    plan.popular
                      ? "btn-primary mt-6 w-full justify-center px-5 py-3 text-sm"
                      : tone === "student"
                        ? "btn-student mt-6 w-full justify-center px-5 py-3 text-sm"
                        : "btn-secondary mt-6 w-full justify-center px-5 py-3 text-sm"
                  }`}
                >
                  {plan.cta.label}
                  <DemoIcon name="arrow" size={16} />
                </Link>
              )}
            </motion.article>
          ))}
        </div>

        {note ? (
          <p className="mx-auto mt-6 max-w-2xl border-t border-line px-4 pt-4 text-center text-caption leading-7 text-ink-muted">
            {note}
          </p>
        ) : null}

        {footerLink ? (
          <p className="mt-4 text-center">
            <a
              href={footerLink.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-soft underline underline-offset-4 hover-text-primary-deep"
            >
              {footerLink.label}
            </a>
          </p>
        ) : null}
      </div>
    </section>
  );
}
