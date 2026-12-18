"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const THEME_CHANGE_EVENT = "nazemly:theme-change";

function readDarkMode() {
  return document.documentElement.classList.contains("dark");
}

export default function ThemeToggle({
  className = "",
  hideLabel = false,
}: {
  className?: string;
  hideLabel?: boolean;
}) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const syncTheme = () => setIsDark(readDarkMode());
    syncTheme();
    window.addEventListener(THEME_CHANGE_EVENT, syncTheme);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, syncTheme);
  }, []);

  function toggleTheme() {
    const nextIsDark = !readDarkMode();
    document.documentElement.classList.toggle("dark", nextIsDark);
    document.cookie = `nazemly-theme=${nextIsDark ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax`;
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  const label = isDark ? "الوضع النهاري" : "الوضع الليلي";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-semibold text-ink-soft transition-colors duration-200 ease-smooth hover:bg-surface-muted hover:text-ink ${className}`}
    >
      {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      {hideLabel ? <span className="sr-only">{label}</span> : <span>{label}</span>}
    </button>
  );
}
