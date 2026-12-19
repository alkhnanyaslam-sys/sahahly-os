"use client";

import { useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

/**
 * الفيديو التوضيحي في الصفحة الرئيسية.
 *
 * بيشتغل مكتوم ولوحده عشان الزائر يشوف الفكرة من غير ما يتفاجئ بصوت،
 * والكابشنز محروقة في الفيديو فالمعنى واصل وهو ساكت. زر واحد واضح
 * بيشغّل الصوت لو حب يسمع التعليق.
 *
 * poster + preload="metadata" عشان الصفحة ما تستناش الفيديو، والنسبة
 * ثابتة (aspect-video) عشان مفيش قفزة في التصميم وهو بيحمّل.
 */
export default function ExplainerVideo() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(true);

  function toggleSound() {
    const video = videoRef.current;
    if (!video) return;
    const next = !video.muted;
    video.muted = next;
    if (!next) {
      // أول ما الصوت يتفتح، لو المتصفح كان مكتّم التشغيل نكمّله.
      void video.play().catch(() => undefined);
    }
    setMuted(next);
  }

  return (
    <div className="relative overflow-hidden rounded-panel border border-line bg-black">
      <div className="relative aspect-video w-full">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          src="/nazemly-explainer.mp4"
          poster="/nazemly-explainer-poster.jpg"
          muted
          autoPlay
          loop
          playsInline
          preload="metadata"
          aria-label="فيديو توضيحي: تصحيح ورق الطلبة سؤال بسؤال، واعتماد المدرس للدرجة"
        />
      </div>

      <button
        type="button"
        onClick={toggleSound}
        aria-pressed={!muted}
        className="absolute bottom-3 left-3 inline-flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {muted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
        {muted ? "شغّل الصوت" : "اكتم الصوت"}
      </button>
    </div>
  );
}
