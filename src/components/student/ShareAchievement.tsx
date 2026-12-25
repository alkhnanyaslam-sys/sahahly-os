"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";

/**
 * مشاركة الإنجاز (من الديمو): زر بيشارك نتيجة الطالب الحقيقية بنص
 * جاهز عبر مشاركة الجهاز، ولو مش متاحة بينسخ النص. مفيش أي رقم
 * غير اللي الطالب حققه فعلًا في الكويز ده.
 */
export default function ShareAchievement({ text, variant = "default" }: { text: string; variant?: "default" | "achieve" }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "إنجازي في نظملي", text });
        return;
      }
      throw new Error("no-share");
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        /* النسخ مش متاح: الزر يفضل ساكت بدل خطأ خام */
      }
    }
  }

  if (variant === "achieve") {
    // زرارا xAchievement في الديمو: مشاركة + نسخ نص الإنجاز.
    return (
      <>
        <button type="button" onClick={() => void share()} className="btn sm amber" aria-live="polite">
          {copied ? "اتنسخ إنجازك" : "شارك إنجازك"}
        </button>
        <button
          type="button"
          className="ghost-btn"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            }).catch(() => undefined);
          }}
        >
          نسخ نص الإنجاز
        </button>
      </>
    );
  }
  return (
    <button type="button" onClick={() => void share()} className="btn teal px-5" aria-live="polite">
      {copied ? <Check size={17} aria-hidden="true" /> : <Share2 size={17} aria-hidden="true" />}
      {copied ? "اتنسخ إنجازك" : "شارك إنجازك"}
    </button>
  );
}
