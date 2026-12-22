"use client";

import { motion, type Variants } from "framer-motion";
import { TRUST_FACTS } from "@/lib/traction";

const reveal: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

export default function Credibility({ initial = "hidden" }: { initial?: string }) {
  return (
    <section id="credibility" className="scroll-mt-24 border-b border-line/70">
      <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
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
          className="mt-8 grid gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-2 lg:grid-cols-4"
          initial={initial}
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          variants={reveal}
        >
          {TRUST_FACTS.map((fact) => (
            <li key={fact.label} className="bg-surface p-4 sm:p-6">
              <p className="font-latin text-lg font-extrabold tracking-tight text-ink">{fact.value}</p>
              <p className="mt-1 text-caption leading-7 text-ink-soft">{fact.label}</p>
            </li>
          ))}
        </motion.ul>

        <motion.p
          initial={initial}
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          variants={reveal}
          className="mt-6 max-w-3xl border-t border-line pt-4 text-caption leading-7 text-ink-soft"
        >
          <span className="font-bold text-ink">آراء المدرسين: </span>
          المكان ده محجوز لأول مدرسين يستخدموا النظام فعلاً. مفيش رأي هنا مكتوب باسم مستعار ولا
          بتقييم نجوم متألف — أول ما يبقى عندنا رأي حقيقي بموافقة صاحبه، بينزل هنا بأسماء أصحابه
          وموافقتهم.
        </motion.p>
      </div>
    </section>
  );
}
