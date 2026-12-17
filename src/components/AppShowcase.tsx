"use client";

import Image from "next/image";
import { motion, useReducedMotion, type Variants } from "framer-motion";

/**
 * صور حقيقية من داخل النظام، مأخوذة من النسخة المنشورة بحساب تجريبي.
 * كل تعليق يصف ما تفعله الشاشة فعلًا، لا وعدًا بميزة.
 */
const SHOTS = [
  {
    src: "/showcase/dashboard.png",
    width: 1440,
    height: 1000,
    label: "لوحة اليوم",
    title: "تبدأ يومك من شاشة واحدة",
    caption:
      "الطلاب النشطون، وأوراق بانتظار مراجعتك، ومتوسط درجات آخر امتحان، وتحصيل الشهر الحالي — كلها محسوبة من بياناتك أنت، وتتحدث وحدها.",
  },
  {
    src: "/showcase/students.png",
    width: 1440,
    height: 1000,
    label: "الطلاب والاشتراكات",
    title: "كل طالب وكوده واشتراكه في صف واحد",
    caption:
      "كود فريد لكل طالب لبطاقة الـ QR والتسليم، واشتراك الشهر بحالته: مدفوع أو جزئي أو متأخر، مع استيراد الطلاب من ملف Excel أو CSV في خطوة واحدة.",
  },
];

const frame: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
};

export default function AppShowcase() {
  const reduceMotion = useReducedMotion();
  const initial = reduceMotion ? "visible" : "hidden";

  return (
    <section id="inside" className="scroll-mt-24 relative overflow-hidden border-y border-line/70 bg-white">
      {/* خط واحد يمرّ على حدّ القسم: الحركة الوحيدة المستقلة هنا */}
      {reduceMotion ? null : (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-sky-400/70 to-transparent"
          initial={{ x: "-30%" }}
          animate={{ x: "130%" }}
          transition={{ duration: 11, repeat: Infinity, ease: "linear" }}
          style={{ willChange: "transform" }}
        />
      )}

      <div className="mx-auto max-w-page px-4 py-16 sm:px-6 sm:py-20">
        <motion.div
          className="max-w-2xl"
          initial={initial}
          whileInView="visible"
          viewport={{ once: true, amount: 0.4 }}
          variants={frame}
        >
          <p className="eyebrow">من داخل النظام</p>
          <h2 className="mt-3 text-2xl font-bold leading-snug text-ink sm:text-3xl">
            ليست صورًا توضيحية. هذه شاشتك بعد أول تسجيل دخول
          </h2>
          <p className="mt-3 text-ink-muted">
            لقطات من النسخة المنشورة نفسها، بحساب مدرس حقيقي وبيانات حقيقية.
          </p>
        </motion.div>

        <div className="mt-10 grid gap-8 lg:grid-cols-2">
          {SHOTS.map((shot, index) => (
            <motion.figure
              key={shot.src}
              initial={initial}
              whileInView="visible"
              viewport={{ once: true, amount: 0.25 }}
              variants={frame}
              transition={{ delay: reduceMotion ? 0 : index * 0.12 }}
              className="group"
            >
              <div className="overflow-hidden rounded-card border border-line bg-white shadow-pop transition-transform duration-300 will-change-transform group-hover:-translate-y-1">
                <div className="flex items-center gap-1.5 border-b border-line/80 bg-surface-muted px-3.5 py-2.5">
                  <span className="size-2 rounded-full bg-line-strong" />
                  <span className="size-2 rounded-full bg-line-strong" />
                  <span className="size-2 rounded-full bg-line-strong" />
                  <span className="mr-auto text-[11px] font-semibold text-ink-muted">{shot.label}</span>
                </div>
                <Image
                  src={shot.src}
                  width={shot.width}
                  height={shot.height}
                  alt={`${shot.label} — ${shot.title}`}
                  className="h-auto w-full"
                  sizes="(min-width: 1024px) 44rem, 100vw"
                />
              </div>
              <figcaption className="mt-4">
                <h3 className="text-base font-bold text-ink">{shot.title}</h3>
                <p className="mt-1.5 text-sm leading-7 text-ink-soft">{shot.caption}</p>
              </figcaption>
            </motion.figure>
          ))}
        </div>
      </div>
    </section>
  );
}
