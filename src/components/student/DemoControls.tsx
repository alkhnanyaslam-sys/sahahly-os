"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";
import StudentSignOut from "@/components/student/StudentSignOut";

/**
 * عناصر تحكم الديمو التفاعلية للطالب: زر الوضع الليلي (x-dark)
 * ومفاتيح الإعدادات (switch) بنفس كلاسات الديمو. الليلي حقيقي
 * (كلاس dark على html + كوكي)، وباقي المفاتيح تفضيلات محفوظة
 * على الجهاز لحد ما يبقى لها إعداد خادمي.
 */

export function useDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `nazemly-theme=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setDark(next);
  }
  return { dark, toggle };
}

/** زر x-dark الديمو: ghost-btn + أيقونة clock + «الوضع الليلي/النهاري». */
export function DarkToggleButton() {
  const { dark, toggle } = useDark();
  return (
    <button type="button" className="ghost-btn" onClick={toggle} aria-pressed={dark}>
      <DemoIcon name="clock" /> {dark ? "الوضع النهاري" : "الوضع الليلي"}
    </button>
  );
}

interface SettingRow {
  key: "notif" | "whatsapp" | "public" | "dark";
  icon: DemoIconName;
  title: string;
  sub: string;
}

/** صفوف إعدادات الديمو حرفيًا (secStudentExtra settings). */
const ROWS: SettingRow[] = [
  { key: "notif", icon: "bell", title: "إشعارات المنصة", sub: "تنبيه بالواجبات والنتائج والمواعيد" },
  { key: "whatsapp", icon: "mail", title: "تنبيهات واتساب لولي الأمر", sub: "تقرير تقدم أسبوعي من مدرسك" },
  { key: "public", icon: "globe", title: "إظهار تقدمي للمدرس", sub: "المدرس يشوف نتائجك وأخطاءك" },
  { key: "dark", icon: "clock", title: "الوضع الليلي", sub: "مظهر داكن مريح للعين بالليل" },
];

const PREFS_KEY = "nazemly-student-settings";

export function SettingsSwitches() {
  const { dark, toggle } = useDark();
  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    notif: true,
    whatsapp: true,
    public: true,
  });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (raw) setPrefs((p) => ({ ...p, ...(JSON.parse(raw) as Record<string, boolean>) }));
    } catch {
      /* تفضيلات الجهاز اختيارية */
    }
  }, []);

  function flip(row: SettingRow) {
    setSaved(false);
    if (row.key === "dark") {
      toggle();
      return;
    }
    setPrefs((p) => ({ ...p, [row.key]: !p[row.key] }));
  }

  function save() {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
    setSaved(true);
  }

  return (
    <section className="card" aria-label="إعدادات التنبيهات والمظهر">
      <div className="rows">
        {ROWS.map((row) => {
          const on = row.key === "dark" ? dark : Boolean(prefs[row.key]);
          return (
            <div className="row-item" key={row.key}>
              <span className="ric" style={{ background: "var(--d-blue-soft)", color: "var(--d-blue)" }}>
                <DemoIcon name={row.icon} />
              </span>
              <div>
                <b>{row.title}</b>
                <span className="sub">{row.sub}</span>
              </div>
              <span className="end">
                <button
                  type="button"
                  className={`switch${on ? " on" : ""}`}
                  onClick={() => flip(row)}
                  aria-pressed={on}
                  aria-label={`تبديل ${row.title}`}
                />
              </span>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1.1rem", alignItems: "center" }}>
        <button type="button" className="btn" onClick={save}>
          حفظ الإعدادات
        </button>
        <Link href="/student/profile" className="ghost-btn" style={{ textDecoration: "none" }}>
          ملفي الدراسي
        </Link>
        <StudentSignOut label="تسجيل الخروج" />
        {saved ? <span className="pill green">اتحفظت إعداداتك ✓</span> : null}
      </div>
    </section>
  );
}
