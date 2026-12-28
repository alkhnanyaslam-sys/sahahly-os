/**
 * اختبار ذاتي لإعدادات المنصة والأدوار الإدارية.
 * تشغيل: ./node_modules/.bin/tsx scripts/platform-settings-roles-selftest.ts
 * بيتحقق من: fallback الإعدادات، أثر كل إعداد (اسم/عملة/صيانة/تسجيل/تجربة)،
 * ومصفوفة سماح/رفض كل دور إداري على النطاقات الحرجة.
 */
import assert from "node:assert";
import {
  DEFAULT_PLATFORM_SETTINGS,
  currencyLabel,
  formatMoney,
  normalizePlatformSettings,
} from "../src/lib/platform-settings-core";
import {
  ALL_ADMIN_SCOPES,
  ROLE_SCOPES,
  isAssignableAdminRole,
  roleHasScope,
  type AdminRole,
  type AdminScope,
} from "../src/lib/admin-roles";
import { trialState } from "../src/lib/student-trial";
import { teacherPlans, studentPlans, teacherPlanNote } from "../src/lib/plans";
import { FALLBACK_PRICING, priceSentenceFrom } from "../src/lib/pricing";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

/* ---------------- الإعدادات: fallback وسلامة ---------------- */

check("غياب الصف بيرجع لسلوك المنصة الحالي حرفيًا", () => {
  assert.deepEqual(normalizePlatformSettings(null), DEFAULT_PLATFORM_SETTINGS);
  assert.equal(DEFAULT_PLATFORM_SETTINGS.platformName, "NAZEMLY OS");
  assert.equal(DEFAULT_PLATFORM_SETTINGS.currency, "EGP");
  assert.equal(DEFAULT_PLATFORM_SETTINGS.maintenanceMode, false);
  assert.equal(DEFAULT_PLATFORM_SETTINGS.registrationEnabled, true);
  assert.equal(DEFAULT_PLATFORM_SETTINGS.trialDays, 7);
});

check("قيم بايظة ما تقفلش المنصة ولا تكسر الصفحة", () => {
  const s = normalizePlatformSettings({
    platform_name: "",
    currency: "egp!",
    maintenance_mode: "yes",
    maintenance_message: "",
    registration_enabled: "no",
    default_trial_days: 9999,
  });
  assert.deepEqual(s, DEFAULT_PLATFORM_SETTINGS);
});

check("قيم سليمة بتتقرا كما هي", () => {
  const s = normalizePlatformSettings({
    platform_name: "منصتي",
    currency: "USD",
    maintenance_mode: true,
    maintenance_message: "بنطوّر المنصة، راجعين قريب.",
    registration_enabled: false,
    default_trial_days: 14,
  });
  assert.equal(s.platformName, "منصتي");
  assert.equal(s.currency, "USD");
  assert.equal(s.maintenanceMode, true);
  assert.equal(s.registrationEnabled, false);
  assert.equal(s.trialDays, 14);
});

/* ---------------- أثر كل إعداد ---------------- */

check("العملة: وحدة الأسعار بتتغير والأرقام ثابتة", () => {
  assert.equal(currencyLabel("EGP"), "جنيه");
  assert.equal(formatMoney(350, "EGP"), "350 جنيه");
  assert.equal(formatMoney(350, "USD"), "350 USD");
  const egpPlans = teacherPlans("EGP");
  const usdPlans = teacherPlans("USD");
  assert.equal(egpPlans[0].price, usdPlans[0].price);
  assert.match(egpPlans[0].priceNote ?? "", /جنيه/);
  assert.match(usdPlans[0].priceNote ?? "", /USD/);
  assert.match(studentPlans("USD")[1].priceNote ?? "", /USD/);
  assert.match(teacherPlanNote("USD"), /100 USD/);
  assert.match(priceSentenceFrom("student", FALLBACK_PRICING, "USD"), /USD/);
  assert.match(priceSentenceFrom("teacher", FALLBACK_PRICING, "EGP"), /جنيه/);
});

check("التجربة: عدد الأيام بيغيّر نهاية تجربة الطالب فعليًا", () => {
  const created = new Date("2026-12-01T00:00:00Z");
  const day8 = new Date("2026-12-09T00:00:00Z");
  assert.equal(trialState(created, day8, 7).expired, true);
  assert.equal(trialState(created, day8, 14).expired, false);
  assert.equal(trialState(created, day8).expired, true); // الافتراضي 7
  assert.equal(trialState(created, created, 0).expired, true);
});

check("الصيانة والتسجيل: أعلام صريحة بس هي اللي بتأثر", () => {
  assert.equal(normalizePlatformSettings({ maintenance_mode: true }).maintenanceMode, true);
  assert.equal(normalizePlatformSettings({ maintenance_mode: 1 }).maintenanceMode, false);
  assert.equal(normalizePlatformSettings({ registration_enabled: false }).registrationEnabled, false);
  assert.equal(normalizePlatformSettings({ registration_enabled: 0 }).registrationEnabled, true);
});

/* ---------------- الأدوار: سماح ورفض ---------------- */

const expectations: Record<AdminRole, Partial<Record<AdminScope, boolean>>> = {
  owner: {
    "settings.write": true,
    "roles.manage": true,
    "backup.manage": true,
    "users.export": true,
  },
  admin: {
    "settings.write": false, // إعدادات المنصة للمالك بس
    "roles.manage": false, // تعيين الأدوار للمالك بس
    "settings.view": true,
    "users.manage": true,
    "users.export": true,
    "content.manage": true,
    "payments.view": true,
    "backup.manage": true,
    "audit.view": true,
  },
  content_manager: {
    "content.manage": true,
    "content.review": true,
    "books.manage": true,
    "ingestion.manage": true,
    "users.view": false,
    "payments.view": false,
    "settings.view": false,
    "roles.manage": false,
    "users.export": false,
  },
  reviewer: {
    "content.view": true,
    "content.review": true,
    "content.manage": false, // لا إنشاء ولا استيراد ولا حذف
    "books.manage": false,
    "users.view": false,
    "analytics.view": false,
  },
  support: {
    "users.view": true,
    "payments.view": true,
    "results.view": true,
    "users.manage": false,
    "users.export": false,
    "content.view": false,
    "notifications.manage": false,
  },
  analyst: {
    "analytics.view": true,
    "payments.view": true,
    "users.view": true,
    "users.manage": false,
    "content.manage": false,
    "content.review": false,
    "settings.view": false,
    "audit.view": false,
  },
};

for (const [role, scopes] of Object.entries(expectations)) {
  check(`دور ${role}: مصفوفة السماح والرفض`, () => {
    for (const [scope, allowed] of Object.entries(scopes)) {
      assert.equal(
        roleHasScope(role as AdminRole, scope as AdminScope),
        allowed,
        `${role} / ${scope}`
      );
    }
  });
}

check("المالك وحده له كل النطاقات، ومفيش دور قابل للتعيين اسمه owner", () => {
  assert.equal(ROLE_SCOPES.owner.length, ALL_ADMIN_SCOPES.length);
  assert.equal(isAssignableAdminRole("owner"), false);
  assert.equal(isAssignableAdminRole("admin"), true);
  assert.equal(isAssignableAdminRole("superuser"), false);
  for (const role of ["admin", "content_manager", "reviewer", "support", "analyst"] as const) {
    assert.equal(roleHasScope(role, "roles.manage"), false);
    assert.equal(roleHasScope(role, "settings.write"), false);
  }
});

check("كل دور يقدر يشوف النظرة العامة والبحث، والبحث مفلتر بنطاقاته", () => {
  for (const role of Object.keys(ROLE_SCOPES) as AdminRole[]) {
    assert.equal(roleHasScope(role, "dashboard.view"), true, role);
    assert.equal(roleHasScope(role, "search.use"), true, role);
  }
  // مجموعات البحث: الدعم ما يشوفش الأسئلة، ومدير المحتوى ما يشوفش المستخدمين
  assert.equal(roleHasScope("support", "content.view"), false);
  assert.equal(roleHasScope("content_manager", "users.view"), false);
});

console.log(`\n${passed} checks passed`);
