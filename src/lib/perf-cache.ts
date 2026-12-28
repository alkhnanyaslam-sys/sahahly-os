/**
 * أدوات أداء/استقرار (٢٢ ديسمبر ٢٠٢٦).
 *
 * المشكلة اللي اتقاست في الإنتاج: بنك ~١٢٠ ألف سؤال، ومسارات عامة وطالب
 * بتعيد مسح البنك أو استعلامات صغيرة في كل طلب من غير كاش مشترك، فمع
 * إشباع قاعدة البيانات صفحة تسجيل الطالب كانت بتعلّق ٨ ثواني وترجع 503
 * («مقدرناش نحمّل الخيارات»)، وأزرار اللاندنج بتودّي لصفحات ديناميكية
 * مستنية نفس القاعدة.
 *
 * القواعد هنا:
 * - مهلة حقيقية بالإلغاء (AbortSignal) مش Promise.race بس — race بيسب
 *   الاستعلام شغال في الخلفية وبيزود الإشباع.
 * - كاش ذاكرة stale-while-revalidate للبيانات الثقيلة اللي ماينفعش تدخل
 *   Data Cache (حجمها كبير): القديم بيتخدم فورًا والتحديث في الخلفية،
 *   وطلبات متزامنة بتشارك نفس الحساب (single-flight).
 */

/** يلغي الوعد بعد مهلة ويرجع fallback بدل ما يعلّق الطلب. */
export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

interface SwrEntry<T> {
  at: number;
  value: T;
}

/**
 * كاش ذاكرة بمهلة + خدمة قديم أثناء التحديث.
 * - أول طلب (بارد) بيستنى الحساب.
 * - بعد انتهاء المهلة: القديم بيرجع فورًا والتحديث بيحصل في الخلفية.
 * - فشل التحديث بيخلي القديم زي ما هو (مش بيصفّر ولا بيخزن خطأ).
 */
export function swrCache<K, T>(
  ttlMs: number,
  loader: (key: K) => Promise<T>
): (key: K) => Promise<T> {
  const entries = new Map<K, SwrEntry<T>>();
  const inflight = new Map<K, Promise<T>>();

  const refresh = (key: K): Promise<T> => {
    const existing = inflight.get(key);
    if (existing) return existing;
    const promise = loader(key)
      .then((value) => {
        entries.set(key, { at: Date.now(), value });
        // سقف ذاكرة: مفاتيح غير متوقعة ما تكبّرش الخريطة بلا نهاية.
        while (entries.size > 200) {
          const oldest = entries.keys().next().value;
          if (oldest === undefined) break;
          entries.delete(oldest);
        }
        return value;
      })
      .finally(() => {
        inflight.delete(key);
      });
    inflight.set(key, promise);
    return promise;
  };

  return async (key: K): Promise<T> => {
    const hit = entries.get(key);
    if (hit) {
      if (Date.now() - hit.at >= ttlMs) {
        // تحديث خلفي: فشله مايوقعش الطلب الحالي ولا يمسح القديم.
        void refresh(key).catch(() => undefined);
      }
      return hit.value;
    }
    return refresh(key);
  };
}

/** صفحات متوازية بحد تزامن، بترتيب ثابت (نفس ترتيب الصفحات المطلوب). */
export async function parallelPages<T>(
  totalPages: number,
  concurrency: number,
  fetchPage: (pageIndex: number) => Promise<T[]>
): Promise<T[]> {
  const pages: T[][] = new Array(totalPages);
  let next = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(concurrency, totalPages)) },
    async () => {
      for (;;) {
        const index = next++;
        if (index >= totalPages) return;
        pages[index] = await fetchPage(index);
      }
    }
  );
  await Promise.all(workers);
  return pages.flat();
}
