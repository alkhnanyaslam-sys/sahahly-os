/**
 * فحص روابط واتساب أولياء الأمور: تطبيع الأرقام وقوالب المدرس.
 * تشغيل: npm run check:whatsapp — بلا شبكة ولا قاعدة.
 */
import {
  normalizeWhatsAppNumber,
  renderTemplate,
  whatsappUrl,
} from "../src/lib/whatsapp-link";
import { normalizeEgyptPhone } from "../src/lib/utils";

let failures = 0;
function check(label: string, ok: boolean) {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failures += 1;
}

// أرقام مصرية صالحة بكل الصيغ
check("محلي 010", normalizeWhatsAppNumber("01099999999") === "201099999999");
check("دولي +20", normalizeWhatsAppNumber("+20 109 999 9999") === "201099999999");
check("00 دولي", normalizeWhatsAppNumber("00201199999999") === "201199999999");
check("بدون صفر", normalizeWhatsAppNumber("1099999999") === "201099999999");
check("أرقام عربية ٠١٠", normalizeWhatsAppNumber("٠١٠٩٩٩٩٩٩٩٩") === "201099999999");
check("دولي عام", normalizeWhatsAppNumber("+1 555 010 0123") === "15550100123");

// أرقام لازم تترفض
check("013 مش موبايل مصري", normalizeWhatsAppNumber("01312345678") === null);
check("قصير من غير كود دولة", normalizeWhatsAppNumber("12345678") === null);
check("أرضي مصري", normalizeWhatsAppNumber("0223456789") === null);
check("دولي مصري أرضي", normalizeWhatsAppNumber("20223456789") === null);
check("فاضي", normalizeWhatsAppNumber("") === null && normalizeWhatsAppNumber(null) === null);

// رقم ولي الأمر عند إنشاء الطالب
check("ولي أمر بأرقام عربية", normalizeEgyptPhone("٠١٠٩٩٩٩٩٩٩٩") === "201099999999");
check("ولي أمر 013 يترفض", normalizeEgyptPhone("01312345678") === null);

// رابط wa.me لولي الأمر مع نص مرمّز
const url = whatsappUrl("01099999999", "تقرير طالب تجريبي: حضر ٣ من ٤");
check("wa.me برقم الولي ونص مرمّز", !!url && url.startsWith("https://wa.me/201099999999?text=") && decodeURIComponent(url.split("text=")[1]) === "تقرير طالب تجريبي: حضر ٣ من ٤");
check("wa.me برقم غلط = null", whatsappUrl("01312345678", "x") === null);

// قوالب المدرس
check(
  "قالب مخصص يستبدل المتغيرات",
  renderTemplate("تقرير {student}: حضر {present} وغاب {absent}", { student: "أحمد", present: 3, absent: 1 }, "افتراضي") ===
    "تقرير أحمد: حضر 3 وغاب 1"
);
check("قالب فاضي = الافتراضي", renderTemplate("  ", { student: "أحمد" }, "افتراضي") === "افتراضي");
check("من غير قالب = الافتراضي", renderTemplate(null, {}, "افتراضي") === "افتراضي");
check(
  "متغير مجهول يفضل ظاهر للمعاينة",
  renderTemplate("أهلًا {student} {unknown}", { student: "أحمد" }, "افتراضي") === "أهلًا أحمد {unknown}"
);

if (failures) {
  console.error(`whatsapp-link-selftest: ${failures} فشل`);
  process.exit(1);
}
console.log("whatsapp-link-selftest: OK");
