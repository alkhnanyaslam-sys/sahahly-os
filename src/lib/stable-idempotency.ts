/**
 * مفتاح عدم تكرار ثابت لكل محاولة منطقية واحدة.
 *
 * المشكلة اللي بيحلها: توليد مفتاح جديد عند كل ضغطة/إعادة إرسال
 * (`plan.id-Date.now()`) بيخلي السيرفر يشوف كل إعادة كعملية جديدة،
 * فطلب التفعيل يتسجل مرتين لو الشبكة وقعت بعد ما الطلب وصل فعلًا.
 *
 * القاعدة: المفتاح بيتولد مرة واحدة لنطاق المحاولة (مثلًا خطة + برومو)،
 * ويفضل ثابتًا عبر الإعادات وتحديث الصفحة داخل نفس جلسة التبويب،
 * ولا يتمسح إلا بعد نجاح مؤكد — فالعملية اللي بعدها تاخد مفتاحًا جديدًا.
 */

export interface KeyStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PREFIX = "nz_idem_";
const KEY_PATTERN = /^[A-Za-z0-9-]{8,80}$/;

function storageKey(scope: string): string {
  return `${PREFIX}${scope}`;
}

/**
 * يرجّع مفتاح المحاولة الحالي للنطاق، أو يولّد واحدًا ويحفظه.
 * التخزين ممكن يكون مقفولًا (وضع خاص/حظر): ساعتها بنرجّع مفتاحًا
 * مولّدًا من غير حفظ — الإعادة في نفس الضغطة لسه محمية بحالة الانشغال،
 * والسيرفر عنده حدوده التانية (طلبات معلّقة قصوى).
 */
export function stableIdempotencyKey(
  storage: KeyStorage | null,
  scope: string,
  generate: () => string
): string {
  if (storage) {
    try {
      const saved = storage.getItem(storageKey(scope));
      if (saved && KEY_PATTERN.test(saved)) return saved;
      const fresh = generate();
      storage.setItem(storageKey(scope), fresh);
      return fresh;
    } catch {
      // تخزين مقفول: كمّل بمفتاح مولّد.
    }
  }
  return generate();
}

/** بعد نجاح مؤكد بس: المحاولة خلصت، واللي بعدها عملية جديدة بمفتاح جديد. */
export function clearStableIdempotencyKey(storage: KeyStorage | null, scope: string): void {
  if (!storage) return;
  try {
    storage.removeItem(storageKey(scope));
  } catch {
    // تخزين مقفول: مفيش حاجة تتمسح أصلًا.
  }
}

/** نطاق محاولة طلب تفعيل: نفس الخطة ونفس البرومو = نفس المحاولة المنطقية. */
export function billingAttemptScope(planId: string, promoCode: string | null | undefined): string {
  return `billing:${planId}:${(promoCode ?? "").trim().toUpperCase() || "-"}`;
}
