"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * بوابة النوافذ المنبثقة: تنقل أي مودال لآخر <body> حتى لا تُحبس
 * طبقته داخل عنصر أب له سياق تراص خاص (مثل الشريط الجانبي
 * position:sticky)، وهو ما كان يجعل نصوص الصفحة تظهر فوق نافذة
 * تأكيد الخروج متداخلة وغير مقروءة.
 *
 * scopeClass يحمل كلاس النطاق البصري الأصلي (student-exact / nz-auth /
 * nz-teacher / nz-owner) حتى تظل أنماط الديمو المقيّدة بالنطاق تعمل
 * كما هي بعد النقل. يقفل تمرير الخلفية ويغلق بـEsc عند تمرير onClose.
 */
export default function ModalPortal({
  scopeClass,
  onClose,
  children,
}: {
  scopeClass?: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    if (!onClose) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!mounted) return null;
  return createPortal(
    <div className={scopeClass}>{children}</div>,
    document.body
  );
}
