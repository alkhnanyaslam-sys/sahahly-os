"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, PlayCircle, X } from "lucide-react";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import { OPEN_INTRO_EVENT } from "@/components/SplashIntro";

export default function Navbar() {
  const [open, setOpen] = useState(false);

  const links = siteConfig.navLinks.filter((l) => l.href !== "/login");
  // سطح المكتب: ٤ روابط أساسية بس عشان الشريط ميبقاش مزدحم؛
  // باقي الروابط (مسابقة/أسئلة/تسليم) في قائمة الموبايل والفوتر.
  const desktopLinks = links.filter((l) =>
    ["/#bank", "/#features", "/#students", "/#pricing"].includes(l.href)
  );

  return (
    <header className="no-print sticky top-0 z-40 w-full border-b border-line bg-surface/90 backdrop-blur">
      <nav
        className="mx-auto grid h-16 max-w-page grid-cols-[auto_1fr_auto] items-center gap-4 px-4 sm:px-6"
        aria-label="التنقل الرئيسي"
      >
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2.5"
          onClick={() => setOpen(false)}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-sky-600 text-white">
            <BrandMark className="h-[20px] w-[20px]" />
          </span>
          <BrandLockup />
        </Link>

        {/* روابط سطح المكتب من lg بس: عند 768 مجموع العلامة والروابط وأزرار
            الدخول أوسع من الشاشة، فكانت بتتقص بدل ما تتحول لقائمة. */}
        <ul className="hidden items-center justify-center gap-1 lg:flex">
          {desktopLinks.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="nav-link"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-2 lg:flex">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_INTRO_EVENT))}
            className="btn-ghost px-3"
          >
            <PlayCircle size={17} aria-hidden="true" />
            شرح نظملي
          </button>
          <AccessibilitySettings className="w-11 justify-center px-0" />
          <ThemeToggle className="w-11 justify-center px-0" hideLabel />
          <Link href="/login" className="btn-ghost">
            تسجيل الدخول
          </Link>
          <Link href="/signup" className="btn-primary">
            جرّب أسبوعًا مجانًا
          </Link>
        </div>

        <div className="flex items-center gap-1.5 lg:hidden">
          <AccessibilitySettings className="w-11 justify-center px-0" />
          <ThemeToggle className="w-11 justify-center px-0" hideLabel />
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center rounded-control border border-line text-ink-soft transition-colors duration-200 ease-smooth hover:bg-surface-muted"
            aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </nav>

      <div
        id="mobile-menu"
        className={cn(
          "border-t border-line bg-surface lg:hidden",
          open ? "block" : "hidden"
        )}
      >
        <ul className="mx-auto flex max-w-page flex-col gap-0.5 px-4 py-3 sm:px-6">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={() => setOpen(false)}
                className="nav-link w-full"
              >
                {link.label}
              </Link>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                window.dispatchEvent(new Event(OPEN_INTRO_EVENT));
              }}
              className="nav-link w-full"
            >
              <PlayCircle size={17} aria-hidden="true" />
              شرح نظملي
            </button>
          </li>
          <li className="mt-2 flex flex-col gap-2 border-t border-line pt-3">
            <Link href="/login" onClick={() => setOpen(false)} className="btn-secondary">
              تسجيل الدخول
            </Link>
            <Link href="/signup" onClick={() => setOpen(false)} className="btn-primary">
              جرّب أسبوعًا مجانًا
            </Link>
          </li>
        </ul>
      </div>
    </header>
  );
}
