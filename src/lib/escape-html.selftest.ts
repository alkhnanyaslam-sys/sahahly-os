/**
 * اختبارات وحدة لتهريب HTML في قوالب البريد.
 * تشغيل: npx tsx src/lib/escape-html.selftest.ts
 */
import assert from "node:assert/strict";
import { escapeHtml } from "./escape-html";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
}

check("وسم script في الاسم يبقى نصًا مش وسمًا", () => {
  assert.equal(
    escapeHtml('<script>alert("x")</script>'),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"
  );
});

check("رابط/صورة مزروعة في الاسم تتقفل", () => {
  assert.equal(
    escapeHtml('<a href="https://evil.example">اضغط</a><img src=x onerror=alert(1)>'),
    "&lt;a href=&quot;https://evil.example&quot;&gt;اضغط&lt;/a&gt;&lt;img src=x onerror=alert(1)&gt;"
  );
});

check("علامات الاقتباس والأبوستروف تتهرب", () => {
  assert.equal(escapeHtml(`"a" 'b'`), "&quot;a&quot; &#39;b&#39;");
});

check("& تتهرب الأول من غير تهريب مزدوج للباقي", () => {
  assert.equal(escapeHtml("A & B < C"), "A &amp; B &lt; C");
  assert.equal(escapeHtml("&lt;"), "&amp;lt;");
});

check("الاسم العربي والكود الرقمي يعدوا زي ما هم", () => {
  assert.equal(escapeHtml("إسلام"), "إسلام");
  assert.equal(escapeHtml("123456"), "123456");
});

console.log(`\n${passed} passed`);
