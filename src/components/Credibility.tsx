"use client";

import Image from "next/image";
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

        <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          {/* مكان الفيديو التوضيحي: إطار جاهز وصورة حقيقية، من غير أي وعد إنه موجود */}
          <motion.figure
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={reveal}
            className="panel overflow-hidden"
          >
            <div className="relative aspect-[16/10] overflow-hidden bg-surface-muted">
              <Image
                src={DEMO_VIDEO.poster}
                width={1280}
                height={780}
                alt="شاشة مراجعة الورق في نظام نظملي، الصورة اللي هتكون غلاف الفيديو التوضيحي"
                className="h-full w-full object-cover object-top opacity-45"
                sizes="(min-width: 1024px) 640px, 100vw"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-surface/55 via-surface/75 to-surface/90 px-6">
                <div className="flex flex-col items-center gap-2 rounded-panel border border-line bg-surface/95 px-6 py-5 text-center shadow-raised backdrop-blur-sm">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface-muted text-ink-muted">
                    <Video size={19} aria-hidden="true" />
                  </span>
                  <p className="text-sm font-bold text-ink">الفيديو التوضيحي · {DEMO_VIDEO.duration}</p>
                  <span className="badge-quiet inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold">
                    <Clock3 size={12} aria-hidden="true" />
                    قيد التسجيل
                  </span>
                </div>
              </div>
            </div>
            <figcaption className="border-t border-line px-5 py-4 text-caption leading-7 text-ink-soft">
              ده مكان الفيديو، والشاشة اللي وراه من النظام الحقيقي. أول ما يتسجل الفيديو بيتحط هنا
              ويتشغّل من الصفحة — مش بنقول إنه موجود قبل ما يكون موجود.
            </figcaption>
          </motion.figure>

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
