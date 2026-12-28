"use client";

import { useEffect, useState } from "react";
import DemoIcon, { type DemoIconName } from "@/components/dashboard/DemoIcon";
import { useToast } from "@/components/Toast";

/**
 * مفاتيح إعدادات الديمو حرفيًا (settings rows + .switch):
 * إشعارات المنصة، تقارير واتساب لولي الأمر، صفحة مدرس عامة، الوضع الليلي.
 * الليلي حقيقي (نفس آلية ThemeToggle: كلاس dark + كوكي nazemly-theme).
 * التلاتة التانيين تفضيلات محفوظة على الجهاز (localStorage) لأن مفيش
 * عمود إعدادات لها في قاعدة البيانات — بلا تغيير مخطط، وتُذكر كفرق.
 * زر «حفظ الإعدادات» بيأكد الحفظ، والخروج بيودي لقسم الخروج الحقيقي.
 */
const STORAGE_KEY = "nazemly-teacher-settings";
const THEME_CHANGE_EVENT = "nazemly:theme-change";

type Prefs = { notif: boolean; whatsapp: boolean; public: boolean };

const ROWS: { key: keyof Prefs | "dark"; icon: DemoIconName; label: string; sub: string }[] = [
  { key: "notif", icon: "bell", label: "إشعارات المنصة", sub: "تنبيه عند تسليم واجب أو اكتمال تصحيح" },
  { key: "whatsapp", icon: "mail", label: "تقارير واتساب لولي الأمر", sub: "تقرير أسبوعي لكل طالب — بيتبعت من واتسابك انت بإيدك" },
  { key: "public", icon: "globe", label: "صفحة مدرس عامة", sub: "طلاب جداد يقدروا يلاقوك ويسجلوا — روابط مجموعاتك هي بوابتك" },
  { key: "dark", icon: "clock", label: "الوضع الليلي", sub: "ليلي حقيقي بيقلب اللوحة كلها" },
];

export default function TeacherSettingsSwitches() {
  const [prefs, setPrefs] = useState<Prefs>({ notif: true, whatsapp: true, public: false });
  const [dark, setDark] = useState(false);
  const [saved, setSaved] = useState(false);
  const toast = useToast();

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setPrefs((prev) => ({ ...prev, ...(JSON.parse(raw) as Partial<Prefs>) }));
    } catch {
      // تفضيلات جهاز تالفة: نكمل بالافتراضي.
    }
    const sync = () => setDark(document.documentElement.classList.contains("dark"));
    sync();
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, sync);
  }, []);

  function toggle(key: keyof Prefs | "dark") {
    setSaved(false);
    if (key === "dark") {
      const next = !document.documentElement.classList.contains("dark");
      document.documentElement.classList.toggle("dark", next);
      document.cookie = `nazemly-theme=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
      window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
      return;
    }
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // الحفظ على الجهاز اختياري.
      }
      return next;
    });
  }

  return (
    <section className="nz-tcard" aria-label="مفاتيح الإعدادات">
      <div className="nz-rows">
        {ROWS.map((row) => {
          const on = row.key === "dark" ? dark : prefs[row.key];
          return (
            <div key={row.key} className="nz-row-item">
              <div>
                <b>
                  <DemoIcon name={row.icon} size={17} className="inline" /> {row.label}
                </b>
                <span className="sub">{row.sub}</span>
              </div>
              <span className="end">
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`تبديل ${row.label}`}
                  className={`nz-switch${on ? " nz-on" : ""}`}
                  onClick={() => toggle(row.key)}
                />
              </span>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1.1rem", alignItems: "center" }}>
        <button
          type="button"
          className="nz-btn nz-violet nz-sm"
          onClick={() => {
            try {
              window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
            } catch {
              // الحفظ على الجهاز اختياري.
            }
            setSaved(true);
            toast("اتحفظت إعداداتك على جهازك ✓");
          }}
        >
          حفظ الإعدادات
        </button>
        <a href="#sign-out" className="nz-ghost-btn">تسجيل الخروج</a>
        {saved ? (
          <span className="nz-pill2 green" role="status">
            <DemoIcon name="check" size={13} /> اتحفظت على جهازك
          </span>
        ) : null}
      </div>
    </section>
  );
}
