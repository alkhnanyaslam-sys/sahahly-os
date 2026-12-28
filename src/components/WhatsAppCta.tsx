"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { whatsappHref, type WhatsAppVariant } from "@/lib/wa-link";

const POS_KEY = "nz-wa-pos";
const sizeNow = () => (window.innerWidth <= 820 ? 48 : 56);
const MARGIN = 8;

type Pos = { x: number; y: number };

function clampPos(x: number, y: number): Pos {
  const size = sizeNow();
  return {
    x: Math.min(Math.max(x, MARGIN), Math.max(MARGIN, window.innerWidth - size - MARGIN)),
    y: Math.min(Math.max(y, MARGIN), Math.max(MARGIN, window.innerHeight - size - MARGIN)),
  };
}

/**
 * الطريق الصادق للاشتراك اليوم: يفتح واتساب برسالة جاهزة تُعرّف المرسل.
 * لا يأخذ أي بيانات ولا يوعد بشيء نيابةً عن صاحب المنتج.
 * الزر عائم قابل للسحب (طلب إسلام): المستخدم يسحبه لأي مكان
 * بالماوس أو اللمس، وموضعه يتحفظ على جهازه ويبقى أثناء التنقل،
 * والضغطة العادية بدون سحب تفتح واتساب كما هي.
 */
export default function WhatsAppCta({ variant }: { variant?: WhatsAppVariant }) {
  const pathname = usePathname();
  // الطالب بيشوف رسالة الطالب، والباقي بيشوف رسالة المدرس.
  const resolved: WhatsAppVariant = variant ?? (pathname?.startsWith("/student") ? "student" : "teacher");
  // داخل لوحة المدرس لا معنى لدعوة اشتراك: المدرس هو من يُدفع له.
  const onDashboard =
    (pathname?.startsWith("/dashboard") ?? false) || (pathname?.startsWith("/owner") ?? false);
  // اللاندنج زي الديمو: زر واتساب عائم أسفل اليمين، ظاهر دايمًا حتى فوق الفوتر.
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hasBottomNav, setHasBottomNav] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 600);
    try {
      const saved = window.localStorage.getItem(POS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Pos;
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          setPos(clampPos(parsed.x, parsed.y));
        }
      }
    } catch {
      /* موضع محفوظ تالف: نرجع للافتراضي أسفل اليمين */
    }
    const onResize = () => setPos((p) => (p ? clampPos(p.x, p.y) : p));
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // صفحات الطالب فيها شريط سفلي على الهاتف: الزرين يطلعوا فوقه
  // بدل ما يغطوه، ويرجعوا لمكانهم على سطح المكتب/الصفحات العامة.
  useEffect(() => {
    setHasBottomNav(Boolean(document.querySelector(".nz-bottom-nav")));
  }, [pathname]);

  const href = whatsappHref(resolved);

  if (onDashboard) return null;

  const onPointerDown = (event: React.PointerEvent<HTMLAnchorElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      origX: rect.left,
      origY: rect.top,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLAnchorElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    setDragging(true);
    setPos(clampPos(drag.origX + dx, drag.origY + dy));
  };

  const endDrag = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (drag?.moved) {
      // السحب انتهى: امنع فتح واتساب، واحفظ الموضع على الجهاز
      suppressClickRef.current = true;
      setPos((p) => {
        if (p) {
          try {
            window.localStorage.setItem(POS_KEY, JSON.stringify(p));
          } catch {
            /* التخزين غير متاح: الموضع يبقى للجلسة الحالية فقط */
          }
        }
        return p;
      });
    }
  };

  return (
    <>
    <a
      href="https://t.me/nazemlyos"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="قناة نظملي على تيليجرام"
      title="قناة نظملي على تيليجرام"
      className={`no-print nz-floatable nz-float-r fixed z-[109] inline-flex h-12 w-12 lg:h-14 lg:w-14 ${hasBottomNav ? "bottom-[calc(8.7rem+env(safe-area-inset-bottom))] lg:bottom-[calc(1.2rem+env(safe-area-inset-bottom)+4.25rem)]" : "bottom-[calc(4.25rem+env(safe-area-inset-bottom))] lg:bottom-[calc(1.2rem+env(safe-area-inset-bottom)+4.25rem)]"} right-3 lg:right-[1.2rem] select-none items-center justify-center rounded-full border-[3px] border-white bg-[#229ED9] text-white shadow-[0_14px_30px_-10px_rgba(34,158,217,.65)] transition-all duration-200 hover:bg-[#1b8ac2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#229ED9] ${
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      }`}
    >
      <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="pointer-events-none h-[30px] w-[30px] lg:h-9 lg:w-9">
        <circle cx="12" cy="12" r="10" fill="#229ED9" />
        <path
          fill="#fff"
          d="m17.9 6.4-2.25 10.62c-.17.75-.62.93-1.26.58l-3.48-2.57-1.68 1.62c-.19.18-.34.34-.7.34l.25-3.57 6.5-5.87c.28-.25-.06-.39-.44-.14L7 11.1l-3.46-1.08c-.75-.24-.77-.75.16-1.12L17.22 4.7c.63-.23 1.18.14.68 1.7Z"
        />
      </svg>
    </a>
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="دعم نظملي على واتساب"
      title="دعم نظملي على واتساب — اسحبني لأي مكان"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClick={(event) => {
        if (suppressClickRef.current) {
          event.preventDefault();
          suppressClickRef.current = false;
        }
      }}
      onDragStart={(event) => event.preventDefault()}
      style={
        pos
          ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto", touchAction: "none" }
          : { touchAction: "none" }
      }
      className={`no-print nz-floatable nz-float-r fixed z-[109] inline-flex h-12 w-12 cursor-grab lg:h-14 lg:w-14 touch-none select-none items-center justify-center rounded-full border-[3px] border-white bg-[#1faa55] text-white shadow-[0_14px_30px_-10px_rgba(31,170,85,.65)] transition-colors duration-200 hover:bg-[#178a44] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-whatsapp-deep active:cursor-grabbing ${
        pos ? "" : `${hasBottomNav ? "bottom-[calc(5.3rem+env(safe-area-inset-bottom))] lg:bottom-[calc(1.2rem+env(safe-area-inset-bottom))]" : "bottom-[calc(0.85rem+env(safe-area-inset-bottom))] lg:bottom-[calc(1.2rem+env(safe-area-inset-bottom))]"} right-3 lg:right-[1.2rem]`
      } ${
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      } ${dragging ? "scale-110 shadow-[0_18px_36px_-8px_rgba(31,170,85,.8)]" : ""}`}
    >
      {/* أيقونة واتساب نفسها من الديمو حرفيًا (xBrandIcon whatsapp) */}
      <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="pointer-events-none h-[30px] w-[30px] lg:h-9 lg:w-9">
        <circle cx="12" cy="12" r="10" fill="#25D366" />
        <path
          fill="#fff"
          d="M12 5.2a6.7 6.7 0 0 0-5.7 10.1L5.2 19l3.8-1A6.7 6.7 0 1 0 12 5.2Zm3.5 9.4c-.15.42-.87.8-1.2.83-.31.03-.7.14-2.35-.5-1.98-.78-3.24-2.8-3.34-2.93-.1-.13-.8-1.07-.8-2.04s.5-1.45.68-1.65c.18-.2.4-.25.53-.25h.38c.12 0 .28-.05.44.34l.63 1.54c.05.13.09.28.02.45l-.29.42-.3.34c-.1.1-.2.21-.09.41.12.2.53.87 1.14 1.41.78.7 1.44.92 1.65 1.02.2.1.32.09.44-.05l.62-.73c.13-.17.26-.14.44-.09l1.53.72c.18.09.3.13.35.21.04.07.04.42-.11.84Z"
        />
      </svg>
    </a>
    </>
  );
}
