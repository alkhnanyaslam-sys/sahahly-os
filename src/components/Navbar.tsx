"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";

export default function Navbar() {
  const [open, setOpen] = useState(false);

  const links = siteConfig.navLinks.filter((l) => l.href !== "/login");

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
          <span className="flex h-9 w-9 items-center justify-center rounded-[0.625rem] text-white shadow-accent [background-image:var(--brand-grad)]">
            <BrandMark className="h-[20px] w-[20px]" />
          </span>
          <BrandLockup />
        </Link>

        <ul className="hidden items-center justify-center gap-1 md:flex">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="relative rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft transition-colors duration-200 ease-smooth hover:text-ink after:absolute after:inset-x-3 after:-bottom-px after:h-px after:origin-right after:scale-x-0 after:bg-sky-600 after:transition-transform after:duration-200 after:ease-smooth hover:after:scale-x-100"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-2 md:flex">
          <ThemeToggle className="w-11 justify-center px-0" hideLabel />
          <Link href="/login" className="btn-ghost">
            تسجيل الدخول
          </Link>
          <Link href="/signup" className="btn-secondary">
            جرّب أسبوعًا مجانًا
          </Link>
        </div>

        <div className="flex items-center gap-1.5 md:hidden">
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
          "border-t border-line bg-surface md:hidden",
          open ? "block" : "hidden"
        )}
      >
        <ul className="mx-auto flex max-w-page flex-col gap-0.5 px-4 py-3 sm:px-6">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={() => setOpen(false)}
                className="block rounded-control px-3 py-2.5 text-sm font-semibold text-ink-soft transition-colors duration-200 ease-smooth hover:bg-surface-muted hover:text-ink"
              >
                {link.label}
              </Link>
            </li>
          ))}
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
