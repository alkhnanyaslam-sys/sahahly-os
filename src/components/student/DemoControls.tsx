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
    document.cookie = `nazemly-theme=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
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
    // مفاتيح الديمو بتتطبق فورًا (data-action=setting) — بنحفظ على الجهاز
    // في نفس اللحظة، وزر «حفظ الإعدادات» بيأكد الحفظ زي توست الديمو.
    setPrefs((p) => {
      const next = { ...p, [row.key]: !p[row.key] };
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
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

/** خطوات جولة الطالب التعريفية حرفيًا من xTourSteps في الديمو. */
const TOUR_STEPS: [string, string, string][] = [
  [".side", "ابدأ من هنا", "كل أقسامك في القائمة: دروسك وموادك وبنك الأسئلة وأخطاؤك."],
  [".top-search", "بحث سريع", "دور على درس أو قسم من هنا أو بـ Ctrl K."],
  [".main .card", "رحلة النهاردة", "هدف اليوم والمسار المتعرج بيقولولك الخطوة الجاية إيه."],
];

/**
 * زر «جولة تعريفية — ابدأ من هنا» (x-tour) بنفس تفاعل الديمو:
 * تمييز العنصر بـ x-hl، وبطاقة x-tour فيها رجوع/التالي/تخطي/إعادة.
 */
export function StudentTourButton() {
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    document.querySelectorAll(".x-hl").forEach((e) => e.classList.remove("x-hl"));
    if (step === null) return;
    const target = document.querySelector(TOUR_STEPS[step]![0]);
    if (target) {
      target.classList.add("x-hl");
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    return () => {
      document.querySelectorAll(".x-hl").forEach((e) => e.classList.remove("x-hl"));
    };
  }, [step]);

  return (
    <>
      <button type="button" className="btn sm" onClick={() => setStep(0)}>
        <DemoIcon name="map" /> جولة تعريفية — ابدأ من هنا
      </button>
      {step !== null ? (
        <div className="x-tour" id="x-tour" role="dialog" aria-label="جولة تعريفية">
          <span className="pill amber">
            جولة تعريفية — خطوة {step + 1} من {TOUR_STEPS.length}
          </span>
          <h3>{TOUR_STEPS[step]![1]}</h3>
          <p>{TOUR_STEPS[step]![2]}</p>
          <div className="rowb">
            {step > 0 ? (
              <button type="button" className="ghost-btn" onClick={() => setStep(step - 1)}>
                رجوع
              </button>
            ) : null}
            <button
              type="button"
              className="btn sm amber"
              onClick={() => setStep(step + 1 < TOUR_STEPS.length ? step + 1 : null)}
            >
              {step + 1 < TOUR_STEPS.length ? "التالي ←" : "خلصنا، يلا نبدأ"}
            </button>
            <button type="button" className="ghost-btn" onClick={() => setStep(null)}>
              تخطي الجولة
            </button>
            <button type="button" className="ghost-btn" onClick={() => setStep(0)}>
              إعادة من الأول
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
