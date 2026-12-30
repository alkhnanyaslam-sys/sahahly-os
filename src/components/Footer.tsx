"use client";

import Link from "next/link";
import { useState } from "react";
import { DemoBrandIcon, DemoIcon, DemoLogoLock } from "@/components/entry/DemoArt";
import AccessibilitySettings from "@/components/AccessibilitySettings";
import ServiceStatus from "@/components/entry/ServiceStatus";
import { SUPPORT_HOURS_TEXT, SUPPORT_REPLY_TEXT } from "@/lib/support-hours";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP_HREF } from "@/lib/wa-link";

/**
 * فوتر الديمو v10 حرفيًا (xFooterHTML + y-foot-extra في index.html):
 * كحلي مدوّر الحواف، شعار أفقي، عنوان ونص، سوشيال دائرية
 * واتساب/فيسبوك/لينكدإن/تيليجرام فقط، دعم وتواصل (بريد + رقم +
 * نسخ بريد + الأسعار والأسئلة الشائعة)، أزرار FAQ/خصوصية/شروط،
 * حالة خدمة/إتاحة/تثبيت، وحقوق + Developed by Eslam واتساب.
 * نصوص «نسخة تجريبية» ما اتنقلتش لأن دي المنصة الحقيقية؛
 * الروابط كلها لمسارات حقيقية.
 */
export const BRAND_TAGLINE = "نظّم واطمن";
export const SUPPORT_EMAIL = "nazmleyy.os@gmail.com";
export const SUPPORT_WHATSAPP = SUPPORT_WHATSAPP_HREF;
export { SUPPORT_PHONE_DISPLAY };

function SocialLink({
  name,
  href,
  label,
}: {
  name: string;
  href: string;
  label: string;
}) {
  return (
    <a
      className="nz-social-icon"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
    >
      <DemoBrandIcon name={name} />
      <span className="sr-only">{label}</span>
    </a>
  );
}

export default function Footer({
  platformName: _platformName = "NAZEMLY OS",
  variant = "full",
}: {
  platformName?: string;
  variant?: "full" | "compact";
}) {
  void _platformName;
  const [copied, setCopied] = useState(false);

  // داخل الحساب (طالب/مدرس/مالك): وسائل الدعم بس، بلا نصوص تسويقية
  // ولا روابط قانوني/منصة ولا حقوق — بأمر إسلام 2026-12-28.
  if (variant === "compact") {
    return (
      <footer className="nz-footer nz-footer-compact" aria-label="دعم نظملي">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: ".6rem 1.2rem",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <p className="nz-contact-line">
            <DemoBrandIcon name="whatsapp" />
            <span>دعم نظملي:</span>
            <a
              href={SUPPORT_WHATSAPP}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`واتساب دعم نظملي ${SUPPORT_PHONE_DISPLAY}`}
              style={{ color: "#fff", fontWeight: 700 }}
            >
              <b dir="ltr">{SUPPORT_PHONE_DISPLAY}</b>
            </a>
          </p>
          <p className="nz-contact-line">
            <DemoBrandIcon name="mail" />
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("دعم نظملي")}`}
              aria-label="إرسال بريد للدعم"
              style={{ color: "#fff" }}
            >
              <b dir="ltr">{SUPPORT_EMAIL}</b>
            </a>
          </p>
          <p>
            ساعات الدعم: {SUPPORT_HOURS_TEXT}، و{SUPPORT_REPLY_TEXT}.
          </p>
        </div>
      </footer>
    );
  }

  return (
    <footer className="nz-footer" id="x-footer">
      {/* فوتر أربع خانات (اختيار إسلام): شعار وسوشيال / منصة / قانوني / دعم.
          كل الأزرار الثانوية هنا تحت فقط، بلا تكرار مع أعلى اللاندنج. */}
      <div className="nz-foot-grid">
        <div>
          <Link href="/" aria-label="نظملي — الصفحة الرئيسية">
            <DemoLogoLock />
          </Link>
          <h3 style={{ marginTop: ".9rem" }}>
            نظملي — مذاكرتك رحلة منظمة، وفصلك تحت سيطرتك
          </h3>
          <p>
            منصة مستقلة تعتمد على المناهج والمراجع الرسمية المصرية في بناء
            المحتوى والتنظيم، دون ادعاء شراكة أو اعتماد رسمي من أي جهة.
          </p>
          <div className="nz-social" aria-label="روابط التواصل" style={{ marginTop: ".9rem" }}>
            <SocialLink name="whatsapp" href={SUPPORT_WHATSAPP} label="واتساب نظملي" />
            <SocialLink
              name="facebook"
              href="https://www.facebook.com/share/1ZMmhAo6dn/"
              label="صفحة نظملي على فيسبوك"
            />
            <SocialLink
              name="linkedin"
              href="https://www.linkedin.com/in/eslam-sherif-5555b1449?utm_source=share_via&utm_content=profile&utm_medium=member_android"
              label="حساب إسلام على لينكدإن"
            />
            <SocialLink
              name="telegram"
              href="https://t.me/nazemlyos"
              label="قناة نظملي على تيليجرام"
            />
          </div>
        </div>

        <div>
          <h3>المنصة</h3>
          <div className="nz-foot-links">
            <Link href="/pricing" className="nz-ghost-btn">
              <DemoIcon name="crown" /> الأسعار والأسئلة الشائعة
            </Link>
            <Link href="/library" className="nz-ghost-btn">
              <DemoIcon name="book" /> مكتبة الكتب الرسمية
            </Link>
            <Link href="/contest" className="nz-ghost-btn">
              <DemoIcon name="trophy" /> مسابقة نظملي
            </Link>
            <ServiceStatus variant="ghost" label="حالة الخدمة ومواعيد الدعم" />
            <AccessibilitySettings variant="demo" />
          </div>
        </div>

        <div>
          <h3>قانوني</h3>
          <div className="nz-foot-links">
            <Link href="/privacy" className="nz-ghost-btn">
              سياسة الخصوصية
            </Link>
            <Link href="/terms" className="nz-ghost-btn">
              شروط الاستخدام
            </Link>
          </div>
        </div>

        <div>
          <h3>الدعم والتواصل</h3>
          <p className="nz-contact-line">
            <DemoBrandIcon name="mail" />
            <b dir="ltr" style={{ color: "#fff" }}>
              {SUPPORT_EMAIL}
            </b>
          </p>
          <p className="nz-contact-line" style={{ marginTop: ".35rem" }}>
            <DemoBrandIcon name="whatsapp" />
            <b dir="ltr" style={{ color: "#fff" }}>
              {SUPPORT_PHONE_DISPLAY}
            </b>
          </p>
          <p style={{ marginTop: ".55rem" }}>
            ساعات الدعم: {SUPPORT_HOURS_TEXT}، و{SUPPORT_REPLY_TEXT}.
          </p>
          <div
            style={{
              display: "flex",
              gap: ".55rem",
              flexWrap: "wrap",
              marginTop: ".9rem",
              alignItems: "center",
            }}
          >
            <a
              className="nz-social-icon"
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("دعم نظملي")}`}
              aria-label="إرسال بريد للدعم"
              title="إرسال بريد للدعم"
            >
              <DemoBrandIcon name="mail" />
              <span className="sr-only">إرسال بريد للدعم</span>
            </a>
            <SocialLink
              name="whatsapp"
              href={SUPPORT_WHATSAPP}
              label="دعم واتساب نظملي"
            />
            <button
              type="button"
              className="nz-ghost-btn"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(SUPPORT_EMAIL)
                  .then(() => setCopied(true))
                  .catch(() => setCopied(false));
              }}
            >
              {copied ? "اتنسخ بريد الدعم ✓" : "نسخ بريد الدعم"}
            </button>
          </div>
        </div>
      </div>

      <div className="nz-foot-bottom">
        <span>© 2026 NAZEMLY OS — جميع الحقوق محفوظة لنظملي</span>
        <span>•</span>
        <span className="nz-dev">
          Developed by{" "}
          <a
            href={SUPPORT_WHATSAPP}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`واتساب إسلام ${SUPPORT_PHONE_DISPLAY}`}
            title="واتساب إسلام"
          >
            Eslam
          </a>
        </span>
      </div>
    </footer>
  );
}
