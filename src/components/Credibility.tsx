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
            className="flex flex-col gap-3 rounded-panel border border-dashed border-line-strong bg-surface p-6"
          >
            <span className="tile">
              <Quote size={18} aria-hidden="true" />
            </span>
            <h3 className="text-base font-bold text-ink">آراء المدرسين</h3>

            {TESTIMONIALS.length === 0 ? (
              <>
                <div aria-hidden="true" className="flex flex-col gap-3">
                  {[0, 1].map((i) => (
                    <div key={i} className="rounded-panel border border-line bg-surface-muted p-4">
                      <div className="h-2.5 w-full rounded-full bg-line-strong/60" />
                      <div className="mt-2 h-2.5 w-4/5 rounded-full bg-line-strong/40" />
                      <div className="mt-3 flex items-center gap-2">
                        <span className="size-6 rounded-full bg-line-strong/40" />
                        <span className="h-2 w-24 rounded-full bg-line-strong/40" />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-caption leading-7 text-ink-soft">
                  المكان ده محجوز لأول مدرسين يستخدموا النظام فعلاً. مفيش رأي واحد هنا مكتوب باسم
                  مستعار ولا بتقييم نجوم متألف — أول ما يبقى عندنا رأي حقيقي بموافقة صاحبه، بينزل هنا.
                </p>
                <p className="mt-auto flex items-center gap-2 text-caption font-semibold text-ink-muted">
                  <ShieldCheck size={15} aria-hidden="true" className="text-sky-600" />
                  آراء حقيقية، بأسماء أصحابها وموافقتهم.
                </p>
              </>
            ) : (
              <ul className="flex flex-col gap-4">
                {TESTIMONIALS.map((item) => (
                  <li key={item.name} className="border-t border-line pt-4">
                    <p className="text-caption leading-7 text-ink-soft">«{item.quote}»</p>
                    <p className="mt-2 text-caption font-bold text-ink">
                      {item.name}
                      <span className="font-normal text-ink-muted"> · {item.role}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        </div>
      </div>
    </section>
  );
}
