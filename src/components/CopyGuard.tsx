"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * مانع النسخ البسيط: على الصفحات العامة وصفحات الطالب بس.
 * الغرض إن حد ما يقدرش يحدد نص ويسحبه بسهولة، مش حماية حقيقية:
 * النص لسه نص حقيقي في الصفحة، وأي حد يقدر يقرأ مصدر الصفحة أو يصوّر الشاشة.
 * لوحة المدرس مستثناة عن قصد: المدرس محتاج يحدد اسم طالب أو رقمه وينسخه
 * في شغله اليومي، ومنعه ضرر من غير فايدة.
 */
const PROTECTED_PREFIXES = ["/student"];
const PROTECTED_EXACT = ["/", "/faq", "/login", "/signup", "/forgot-password", "/trial-ended"];
const EXCLUDED_PREFIXES = ["/dashboard", "/owner", "/api"];

function isProtected(pathname: string): boolean {
  if (EXCLUDED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return false;
  if (PROTECTED_EXACT.includes(pathname)) return true;
  return PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/** أي عنصر مسموح فيه التحديد: الحقول، وأي عنصر معلّم بأنه للنسخ. */
function allowsSelection(target: EventTarget | null): boolean {
  const element = target instanceof Element ? target : null;
  if (!element) return false;
  return Boolean(
    element.closest("input, textarea, select, [contenteditable='true'], [data-copyable]")
  );
}

export default function CopyGuard() {
  const pathname = usePathname();
  const active = isProtected(pathname ?? "/");

  useEffect(() => {
    const root = document.documentElement;

    if (!active) {
      delete root.dataset.copyGuard;
      return;
    }

    root.dataset.copyGuard = "on";

    const onContextMenu = (event: MouseEvent) => {
      if (allowsSelection(event.target)) return;
      event.preventDefault();
    };

    const onCopyOrCut = (event: ClipboardEvent) => {
      if (allowsSelection(event.target)) return;
      // لو التحديد جوه حقل أو عنصر نسخ، سيب النسخ يشتغل.
      const anchor = window.getSelection()?.anchorNode ?? null;
      const anchorElement =
        anchor instanceof Element ? anchor : anchor?.parentElement ?? null;
      if (anchorElement && allowsSelection(anchorElement)) return;
      event.preventDefault();
    };

    const blockDrag = (event: DragEvent) => {
      if (event.target instanceof HTMLImageElement) event.preventDefault();
    };

    // الصور ما تتسحبش بره الصفحة، سواء بالسحب أو من قائمة المتصفح.
    const hardenImages = () => {
      document.querySelectorAll("img").forEach((image) => {
        image.draggable = false;
      });
    };
    hardenImages();
    const observer = new MutationObserver(hardenImages);
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("copy", onCopyOrCut);
    document.addEventListener("cut", onCopyOrCut);
    document.addEventListener("dragstart", blockDrag);

    return () => {
      observer.disconnect();
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("copy", onCopyOrCut);
      document.removeEventListener("cut", onCopyOrCut);
      document.removeEventListener("dragstart", blockDrag);
      delete root.dataset.copyGuard;
    };
  }, [active]);

  return null;
}
