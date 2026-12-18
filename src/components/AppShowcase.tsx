"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { motion, useReducedMotion, type Variants } from "framer-motion";

/**
 * صور حقيقية من داخل النظام، مأخوذة من النسخة المنشورة بحساب تجريبي.
 * لوحة اليوم ظاهرة في الهيرو، فهنا الشاشة التانية اللي بيسأل عنها: الطلاب والاشتراكات.
 */
const SHOT = {
  src: "/showcase/students.png",
  width: 1440,
  height: 1000,
  label: "الطلاب والاشتراكات",
  title: "كل طالب وكوده واشتراكه في صف واحد",
  caption:
    "كود فريد لكل طالب لبطاقة الـ QR والتسليم، واشتراك الشهر بحالته: مدفوع أو جزئي أو متأخر، مع استيراد الطلاب من ملف Excel أو CSV في خطوة واحدة.",
};

const frame: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } },
};

export default function AppShowcase() {
  const reduceMotion = useReducedMotion();
  const initial = reduceMotion ? "visible" : "hidden";

  return (
    <section id="inside" className="scroll-mt-24 border-t border-line/70 bg-surface">
      <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-24">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-center lg:gap-16">
          <motion.div
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.4 }}
            variants={frame}
          >
            <p className="eyebrow">من داخل شاشة المدرس</p>
            <h2 className="title mt-3">ليست صورًا توضيحية. هذه شاشتك بعد أول تسجيل دخول</h2>
            <p className="mt-3 text-body text-ink-soft">
              لقطات من النسخة المنشورة نفسها، بحساب مدرس حقيقي وبيانات حقيقية.
            </p>
            <Link href="/signup" className="link-quiet mt-5">
              جرّبها على بياناتك
              <ArrowLeft size={15} aria-hidden="true" />
            </Link>
          </motion.div>

          <motion.figure
            initial={initial}
            whileInView="visible"
            viewport={{ once: true, amount: 0.25 }}
            variants={frame}
            className="min-w-0"
          >
            <div className="panel overflow-hidden p-1.5">
              <div className="flex items-center gap-1.5 px-2.5 py-2">
                <span className="size-2 rounded-full bg-line-strong" />
                <span className="size-2 rounded-full bg-line-strong" />
                <span className="size-2 rounded-full bg-line-strong" />
                <span className="mr-auto text-[11px] font-semibold text-ink-muted">{SHOT.label}</span>
              </div>
              <div className="overflow-hidden rounded-[0.875rem] border border-line bg-surface-muted">
                <Image
                  src={SHOT.src}
                  width={SHOT.width}
                  height={SHOT.height}
                  alt={`${SHOT.label} — ${SHOT.title}`}
                  className="h-auto w-full"
                  sizes="(min-width: 1024px) 760px, 100vw"
                />
              </div>
            </div>
            <figcaption className="mt-4">
              <h3 className="text-base font-bold text-ink">{SHOT.title}</h3>
              <p className="mt-1.5 text-caption leading-7 text-ink-soft">{SHOT.caption}</p>
            </figcaption>
          </motion.figure>
        </div>
      </div>
    </section>
  );
}
