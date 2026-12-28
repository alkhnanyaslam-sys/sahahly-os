#!/usr/bin/env tsx
/**
 * فحص توصيل إعلانات المالك: مطابقة الاستهداف fail-closed + وجود
 * القارئ عند الطالب والمدرس. تشغيل: npx tsx scripts/broadcast-delivery-selftest.ts
 */
import { readFileSync } from "node:fs";
import {
  broadcastMatchesStudent,
  broadcastMatchesTeacher,
  isLiveDashboardBroadcast,
  type BroadcastRow,
} from "../src/lib/broadcast-targeting";

let failures = 0;
function check(label: string, ok: boolean) {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failures += 1;
}

const base: BroadcastRow = {
  id: "b1",
  title: "إعلان",
  body: "نص",
  audience_scope: "all",
  plan_id: null,
  audience_system_id: null,
  audience_grade_id: null,
  audience_track_id: null,
  delivery_channel: "dashboard",
  status: "published",
  starts_at: new Date(Date.now() - 60_000).toISOString(),
  ends_at: null,
  created_at: new Date().toISOString(),
};
const profile = { systemId: "sys1", gradeId: "gr3", trackId: "tr-sci" };

// السريان والقناة
check("منشور ساري داخل المنصة يظهر", isLiveDashboardBroadcast(base));
check("مسودة لا تظهر", !isLiveDashboardBroadcast({ ...base, status: "draft" }));
check("مؤرشف لا يظهر", !isLiveDashboardBroadcast({ ...base, status: "archived" }));
check(
  "قناة واتساب وحدها لا تظهر داخل المنصة",
  !isLiveDashboardBroadcast({ ...base, delivery_channel: "whatsapp" })
);
check("قناة both تظهر", isLiveDashboardBroadcast({ ...base, delivery_channel: "both" }));
check(
  "لم يبدأ بعد لا يظهر",
  !isLiveDashboardBroadcast({ ...base, starts_at: new Date(Date.now() + 60_000).toISOString() })
);
check(
  "منتهي لا يظهر",
  !isLiveDashboardBroadcast({ ...base, ends_at: new Date(Date.now() - 1_000).toISOString() })
);

// استهداف الطالب
check("الكل يصل للطالب", broadcastMatchesStudent(base, profile));
check("الطلاب فقط يصل للطالب", broadcastMatchesStudent({ ...base, audience_scope: "students" }, profile));
check("المدرسون فقط لا يصل للطالب", !broadcastMatchesStudent({ ...base, audience_scope: "teachers" }, profile));
check("خطة المدرس لا تصل للطالب", !broadcastMatchesStudent({ ...base, audience_scope: "plan", plan_id: "p1" }, profile));
check("صف مطابق يصل", broadcastMatchesStudent({ ...base, audience_scope: "grade", audience_grade_id: "gr3" }, profile));
check("صف مختلف لا يصل", !broadcastMatchesStudent({ ...base, audience_scope: "grade", audience_grade_id: "gr1" }, profile));
check("شعبة مطابقة تصل", broadcastMatchesStudent({ ...base, audience_scope: "track", audience_track_id: "tr-sci" }, profile));
check("نظام مطابق يصل", broadcastMatchesStudent({ ...base, audience_scope: "system", audience_system_id: "sys1" }, profile));
check("ملف ناقص + استهداف صف = لا يصل (fail-closed)", !broadcastMatchesStudent({ ...base, audience_scope: "grade", audience_grade_id: "gr3" }, null));
check("هدف فارغ لا يصل لأحد", !broadcastMatchesStudent({ ...base, audience_scope: "grade", audience_grade_id: null }, profile));

// استهداف المدرس
check("الكل يصل للمدرس", broadcastMatchesTeacher(base, []));
check("المدرسون فقط يصل للمدرس", broadcastMatchesTeacher({ ...base, audience_scope: "teachers" }, []));
check("الطلاب فقط لا يصل للمدرس", !broadcastMatchesTeacher({ ...base, audience_scope: "students" }, []));
check("صف الطلاب لا يصل للمدرس", !broadcastMatchesTeacher({ ...base, audience_scope: "grade", audience_grade_id: "gr3" }, []));
check("خطته تصل له", broadcastMatchesTeacher({ ...base, audience_scope: "plan", plan_id: "p1" }, ["p1"]));
check("خطة غيره لا تصل", !broadcastMatchesTeacher({ ...base, audience_scope: "plan", plan_id: "p2" }, ["p1"]));

// القارئ موجود فعلًا عند الطرفين (أصل العطل: نشر بلا قارئ)
const notifications = readFileSync("src/lib/notifications.ts", "utf8");
check("notificationsForStudent يدمج إعلانات المنصة", notifications.includes("broadcastsForStudent(userId)"));
check("الطالب المستقل بلا مدرس لا يرجع فارغًا دائمًا", notifications.includes('query.eq("audience_user_id", userId)'));
check("broadcastsForTeacher موجود", notifications.includes("export async function broadcastsForTeacher"));
const teacherPage = readFileSync("src/app/dashboard/notifications/page.tsx", "utf8");
check("صفحة المدرس تعرض إعلانات المنصة", teacherPage.includes("إعلانات المنصة") && teacherPage.includes("broadcastsForTeacher"));
const migration = readFileSync("supabase/migrations/072_broadcast_reads.sql", "utf8");
check("هجرة قراءات الإعلانات additive وRLS مقفولة", migration.includes("create table if not exists public.broadcast_reads") && migration.includes("revoke all"));

if (failures > 0) {
  console.error(`\n${failures} فحص فشل`);
  process.exit(1);
}
console.log("\nكل فحوص توصيل الإعلانات عدّت");
