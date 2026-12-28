"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DemoIcon, type DemoIconName } from "@/components/DemoIcon";
import { PLAY_EXPLAINER_EVENT } from "@/components/entry/Explainer24";
import { isTypingTarget } from "@/lib/keyboard";

/**
 * اختصارات الديمو على اللاندنج شغالة فعليًا:
 * Alt+A إمكانية الوصول، Alt+S حالة الخدمة والدعم،
 * Alt+V شرح المنصة، Alt+I تثبيت التطبيق،
 * Ctrl+K بحث سريع في وجهات اللاندنج الحقيقية.
 */
const DESTINATIONS = [
  { label: "ابدأ كطالب", href: "/student/signup", ic: "grad" },
  { label: "ابدأ كمدرس", href: "/signup", ic: "users" },
  { label: "الأسعار وباقات الطالب والمدرس", href: "/pricing", ic: "crown" },
  { label: "شرح المنصة — أهم مميزات الطالب والمدرس بصوت عربي", href: "#y-player", ic: "play" },
  { label: "الأسئلة الشائعة", href: "/faq", ic: "help" },
  { label: "سياسة الخصوصية", href: "/privacy", ic: "shield" },
  { label: "شروط الاستخدام", href: "/terms", ic: "clipboard" },
  { label: "تبدأ إزاي؟ أربع خطوات بس", href: "#steps", ic: "map" },
];

export default function EntryShortcuts() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSearchOpen(false);
        return;
      }
      const typing = isTypingTarget(event);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        // جوه حقل كتابة الاختصار مش لينا — ما نخطفش الكتابة.
        if (typing) return;
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      // AltGr بييجي Ctrl+Alt: حرف خاص أثناء الكتابة مش اختصار.
      if (!event.altKey || event.ctrlKey || event.metaKey || typing) return;
      const key = event.key.toLowerCase();
      if (key === "a") {
        event.preventDefault();
        window.dispatchEvent(new Event("nazemly:open-a11y"));
      } else if (key === "s") {
        event.preventDefault();
        window.dispatchEvent(new Event("nazemly:open-status"));
      } else if (key === "i") {
        event.preventDefault();
        window.dispatchEvent(new Event("nazemly:open-install"));
      } else if (key === "v") {
        event.preventDefault();
        document
          .getElementById("y-player")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
        window.dispatchEvent(new Event(PLAY_EXPLAINER_EVENT));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (!searchOpen) return null;
  const results = DESTINATIONS.filter((d) => d.label.includes(query.trim()));

  return (
    <div
      className="fixed inset-0 z-[190] grid place-items-start justify-center overflow-y-auto bg-black/50 p-4 pt-[10vh]"
      role="dialog"
      aria-modal="true"
      aria-label="بحث سريع"
      onClick={() => setSearchOpen(false)}
    >
      <div
        className="w-full max-w-[560px] rounded-[20px] bg-surface p-5 text-ink shadow-raised"
        onClick={(event) => event.stopPropagation()}
      >
        <label className="flex items-center gap-2 rounded-[13px] border-2 border-line px-3 py-2">
          <DemoIcon name="spark" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="دوّر في نظملي…"
            aria-label="بحث سريع في نظملي"
            className="w-full bg-transparent outline-none"
          />
        </label>
        <ul className="mt-3 grid gap-1">
          {results.map((d) => (
            <li key={d.href + d.label}>
              <Link
                href={d.href}
                className="flex min-h-11 items-center gap-2 rounded-[11px] px-3 font-semibold hover:bg-surface-muted"
                onClick={() => setSearchOpen(false)}
              >
                <DemoIcon name={d.ic as DemoIconName} /> {d.label}
              </Link>
            </li>
          ))}
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-muted">مفيش نتائج للبحث ده.</li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
