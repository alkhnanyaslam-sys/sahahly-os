"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import ShotFrame, { type Shot } from "@/components/ShotFrame";

/**
 * أهم شاشة في النظام: تصحيح ورقة الطالب. بتاخد أوسع مساحة في الصفحة.
 * لقطة حقيقية من النسخة المنشورة، بحساب تجريبي.
 */
const SHOT: Shot = {
  src: "/showcase/review.png",
  width: 1280,
  height: 780,
  label: "تصحيح ورقة · نظملي",
  alt: "شاشة تصحيح ورقة طالب بعد الاعتماد، وكل إجابة معلّمة على الورقة نفسها",
};

const reveal: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

export default function AppShowcase() {
  const reduceMotion = useReducedMotion();

  return (
    <section id="inside" className="scroll-mt-24 border-t border-line/70 bg-surface">
      <div className="mx-auto max-w-page px-4 py-12 sm:px-6 sm:py-16">
        <motion.div
          className="max-w-2xl"
          initial={reduceMotion ? "visible" : "hidden"}
          whileInView="visible"
          viewport={{ once: true, amount: 0.4 }}
          variants={reveal}
        >
          <p className="eyebrow">الورقة اللي بتاخد أكبر مساحة هنا</p>
          <h2 className="title mt-3">الورقة بتتصحح، وبتتراجع، وبتتعتمد — من غير ما تلمسها تاني</h2>
          <p className="mt-3 text-body text-ink-soft">
            كل إجابة صح معلّمة على الورقة نفسها، والدرجة النهائية 20 من 20 معتمدة قبل ما الطالب يشوفها.
            ده الشغل اللي كان بياخد الليل كله.
          </p>
          <Link href="/signup" className="link-quiet mt-3 min-h-11">
            جرّبها على ورقة من عندك
            <ArrowLeft size={15} aria-hidden="true" />
          </Link>
        </motion.div>

        <div className="mt-8">
          <ShotFrame
            shot={SHOT}
            title="تصحيح ورقة كاملة، والدرجة معتمدة"
            caption="الورقة المرفوعة في النص، والتعليمات الخضراء فوق الإجابات الصح، والشيت الجانبي بالدرجات لكل سؤال. أي تعديل قبل الاعتماد، وبعده الطالب يشوف نتيجته."
            sizes="(min-width: 1280px) 1120px, 100vw"
            fade
          />
        </div>
      </div>
    </section>
  );
}
