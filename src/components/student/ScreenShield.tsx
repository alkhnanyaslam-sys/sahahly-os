"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * حماية بصرية لمحتوى الامتحانات — بالحدود اللي المتصفح بيسمح بيها فعلًا.
 *
 * اللي بيحصل هنا:
 *  - **علامة مائية** خفيفة على كل شاشة فيها أسئلة، مربوطة بالمحاولة (رقم
 *    الجلسة) أو بجلسة المتصفح. مش بيانات شخصية: رقم قصير يرجّع للسجل عندنا.
 *  - **حجب المحتوى لما الصفحة تخرج من التركيز** (تبديل تاب/تطبيق): الشاشة
 *    بتتغطى، فالصورة اللي بتتاخد للحظة دي مش فيها سؤال.
 *  - **منع الطباعة والقص من لوحة المفاتيح** (Ctrl/Cmd+P، Ctrl/Cmd+S)، ومسح
 *    الحافظة عند PrintScreen — محاولة، مش ضمان.
 *
 * اللي **مش** بيحصل، ومهم يتقال للطالب والمالك: تطبيق ويب مايقدرش يمنع تصوير
 * الشاشة. أي حد عنده كاميرا تانية أو أداة تصوير على مستوى النظام هيصوّر.
 * الطبقة دي بتقلّل الحالة السهلة (سكرين شوت بضغطة، طباعة PDF)، وبس.
 */
const PROTECTED_PREFIXES = [
  "/student/quiz/",
  "/student/bank",
  "/student/ministry-practice",
  "/student/assessments/",
];

function watermarkTag(pathname: string): string {
  const attempt = /\/student\/quiz\/([0-9a-fA-F-]{8})/.exec(pathname)?.[1]?.slice(0, 6);
  let token = "";
  try {
    token = window.sessionStorage.getItem("nz-wm") ?? "";
    if (!token) {
      token = Math.random().toString(36).slice(2, 6).toUpperCase();
      window.sessionStorage.setItem("nz-wm", token);
    }
  } catch {
    token = "";
  }
  return attempt ? `NAZEMLY · ${attempt}` : `NAZEMLY · ${token || "—"}`;
}

export default function ScreenShield() {
  const pathname = usePathname() ?? "";
  const active = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const [tag, setTag] = useState("");
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    if (!active) return;
    setTag(watermarkTag(pathname));
  }, [active, pathname]);

  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.dataset.screenShield = "on";

    const hide = () => setCovered(true);
    const show = () => setCovered(false);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hide();
      else show();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const meta = event.ctrlKey || event.metaKey;
      if (meta && ["p", "s"].includes(event.key.toLowerCase())) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // PrintScreen: مفيش حدث رسمي ليه في المتصفحات كلها، وبعضها بيبعته keyup.
      // بنحاول نمسح الحافظة — لو المتصفح رفض، مفيش ضرر.
      if (event.key === "PrintScreen") {
        void navigator.clipboard
          ?.writeText("محتوى محمي — NAZEMLY OS")
          .catch(() => undefined);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", hide);
    window.addEventListener("focus", show);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", hide);
      window.removeEventListener("focus", show);
      window.removeEventListener("keydown", onKeyDown);
      delete root.dataset.screenShield;
    };
  }, [active]);

  if (!active) return null;

  // العلامة SVG متكررة في الخلفية: خفيفة، مش قابلة للتحديد، ومربوطة بالجلسة.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="180"><text x="12" y="100" fill="rgba(15,23,42,0.11)" font-size="13" font-family="Cairo, system-ui, sans-serif" transform="rotate(-24 130 90)">${tag || "NAZEMLY"}</text></svg>`;

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 select-none"
        style={{
          backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
          backgroundRepeat: "repeat",
        }}
      />
      {covered ? (
        <div
          role="presentation"
          className="fixed inset-0 z-40 flex items-center justify-center bg-white/95 px-6 text-center backdrop-blur-sm"
        >
          <div>
            <p className="text-lg font-extrabold text-ink">المحتوى اتغطى</p>
            <p className="mt-2 text-sm leading-7 text-ink-soft">
              الشاشة بتتغطى لما تسيب الصفحة، عشان مفيش حد يشوف سؤالك من وراك.
              <br />
              ارجع للصفحة وهتكمل من نفس السؤال.
            </p>
          </div>
        </div>
      ) : null}
      <p className="hidden print:block print:p-8 print:text-center print:text-base print:font-bold">
        المحتوى ده محمي — الطباعة مقفولة على شاشات الأسئلة والامتحانات في NAZEMLY OS.
      </p>
    </>
  );
}
