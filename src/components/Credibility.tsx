"use client";

import { motion, type Variants } from "framer-motion";
import { Clock3, Quote, ShieldCheck, Video } from "lucide-react";
import { DEMO_VIDEO, TESTIMONIALS, TRUST_FACTS } from "@/lib/traction";

const reveal: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

export default function Credibility({ initial = "hidden" }: { initial?: string }) {
  return (
    <section id="credibility" className="scroll-mt-24 border-b border-line/70">
      <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-24">
        <motion.div
          className="max-w-2xl"
          initial={initial}
          whileInView="visible"
          viewport={{ once: true, amount: 0.4 }}
          variants={reveal}
        >
          <p className="eyebrow">قبل ما تسجل</p>
          <h2 className="title mt-3">شوف النظام نفسه، مش كلام عنه</h2>
          <p className="mt-3 text-body text-ink-soft">
            مفيش أرقام بنفخ بيها ولا آراء بأسماء مستعارة. دي حقائق عن المنتج اللي هتستخدمه، وصور من
            شاشاته الحقيقية.
          </p>
        </motion.div>

        <motion.ul
          className="mt-8 grid gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-2 lg:grid-cols-4"
          initial={initial}
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          variants={reveal}
        >
          {TRUST_FACTS.map((fact) => (
            <li key={fact.label} className="bg-surface p-5">
              <p className="font-latin text-lg font-extrabold tracking-tight text-ink">{fact.value}</p>
              <p className="mt-1 text-caption leading-7 text-ink-soft">{fact.label}</p>
            </li>
          ))}
        </motion.ul>

        <div className="mt-8 grid gap-5">


          {/* مكان آراء المدرسين: مبني ومصمم، وبيتشحن بأراء حقيقية بس */}
          <motion.div
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={reveal}
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-panel border border-dashed border-line-strong bg-surface px-4 py-3"
          >
            <span className="flex items-center gap-2 text-sm font-bold text-ink">
              <Quote size={15} aria-hidden="true" className="text-sky-600" />
              آراء المدرسين
            </span>
            <p className="text-caption leading-6 text-ink-soft">
              المكان ده محجوز لأول مدرسين يستخدموا النظام فعلاً. مفيش رأي واحد هنا مكتوب باسم مستعار
              ولا بتقييم نجوم متألف — أول ما يبقى عندنا رأي حقيقي بموافقة صاحبه، بينزل هنا.
            </p>
            <p className="flex items-center gap-1.5 text-caption font-semibold text-ink-muted">
              <ShieldCheck size={14} aria-hidden="true" className="text-sky-600" />
              آراء حقيقية، بأسماء أصحابها وموافقتهم.
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
