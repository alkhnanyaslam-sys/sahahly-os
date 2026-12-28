/**
 * حالات مفتاح عدم التكرار الثابت (أمن 5 — 2026-12-28):
 * نفس المحاولة المنطقية (خطة + برومو) لازم تفضل بنفس المفتاح عبر
 * الإعادات، والمفتاح ما يتجددش إلا بعد مسحه عقب نجاح مؤكد.
 */
import {
  billingAttemptScope,
  clearStableIdempotencyKey,
  stableIdempotencyKey,
  type KeyStorage,
} from "../../src/lib/stable-idempotency";

let failures = 0;
function check(name: string, condition: boolean) {
  if (!condition) {
    failures += 1;
    console.log(`FAIL ${name}`);
  }
}

function memoryStorage(): KeyStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

let counter = 0;
const generate = () => `key-${++counter}-abcdefgh`;

// إعادة الإرسال بعد وقعة شبكة: نفس النطاق = نفس المفتاح، بلا توليد جديد.
const storage = memoryStorage();
const scope = billingAttemptScope("plan-99", null);
const first = stableIdempotencyKey(storage, scope, generate);
const retry = stableIdempotencyKey(storage, scope, generate);
check("retry reuses the same key", first === retry && counter === 1);

// خطة مختلفة أو برومو مختلف = محاولة منطقية مختلفة = مفتاح مختلف.
const otherPlan = stableIdempotencyKey(storage, billingAttemptScope("plan-449", null), generate);
const withPromo = stableIdempotencyKey(storage, billingAttemptScope("plan-99", "nzm-ab12"), generate);
check("different plan gets a different key", otherPlan !== first);
check("promo changes the attempt scope", withPromo !== first);
check(
  "promo scope is case-insensitive",
  billingAttemptScope("plan-99", "NZM-AB12") === billingAttemptScope("plan-99", "nzm-ab12")
);

// بعد نجاح مؤكد والمسح: العملية الجاية تاخد مفتاحًا جديدًا.
clearStableIdempotencyKey(storage, scope);
const nextPurchase = stableIdempotencyKey(storage, scope, generate);
check("after success-clear a new key is minted", nextPurchase !== first);

// قيمة فاسدة في التخزين ما تتستخدمش كمفتاح.
storage.map.set(`nz_idem_${scope}`, "x");
const healed = stableIdempotencyKey(storage, scope, generate);
check("corrupt stored value is replaced", healed.length >= 8 && healed !== "x");

// تخزين مقفول أو غائب: مفتاح مولّد من غير ما العملية تقع.
const broken: KeyStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};
check("blocked storage still returns a key", stableIdempotencyKey(broken, scope, generate).length >= 8);
check("null storage still returns a key", stableIdempotencyKey(null, scope, generate).length >= 8);
clearStableIdempotencyKey(broken, scope);
clearStableIdempotencyKey(null, scope);

if (failures > 0) {
  console.log(`FAIL idempotency-cases: ${failures} حالة فشلت`);
  process.exit(1);
}
console.log("idempotency-cases: كل الحالات عدّت");
