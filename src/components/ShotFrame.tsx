"use client";

import Image from "next/image";
import { motion, useReducedMotion, type Variants } from "framer-motion";

export type Shot = {
  src: string;
  width: number;
  height: number;
  label: string;
  alt: string;
};

const frame: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } },
};

/** إطار نافذة بلقطات حقيقية من النسخة المنشورة. */
export default function ShotFrame({
  shot,
  title,
  caption,
  sizes,
  className = "",
  priority = false,
  fade = false,
}: {
  shot: Shot;
  title: string;
  caption: string;
  sizes: string;
  className?: string;
  priority?: boolean;
  fade?: boolean;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.figure
      initial={reduceMotion ? "visible" : "hidden"}
      whileInView="visible"
      viewport={{ once: true, amount: 0.2 }}
      variants={frame}
      className={`min-w-0 ${className}`}
    >
      <div className="panel overflow-hidden p-1.5">
        <div className="flex items-center gap-1.5 px-2.5 py-2">
          <span className="size-2 rounded-full bg-line-strong" />
          <span className="size-2 rounded-full bg-line-strong" />
          <span className="size-2 rounded-full bg-line-strong" />
          <span className="mr-auto text-[11px] font-semibold text-ink-muted">{shot.label}</span>
        </div>
        <div className="relative overflow-hidden rounded-[0.875rem] border border-line bg-surface-muted">
          <Image
            src={shot.src}
            width={shot.width}
            height={shot.height}
            alt={shot.alt}
            sizes={sizes}
            priority={priority}
            className="h-auto w-full"
          />
          {fade ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-surface via-surface/85 to-transparent"
            />
          ) : null}
        </div>
      </div>
      <figcaption className="mt-4">
        <h3 className="text-base font-bold text-ink">{title}</h3>
        <p className="mt-1.5 text-caption leading-7 text-ink-soft">{caption}</p>
      </figcaption>
    </motion.figure>
  );
}
