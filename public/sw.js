// Service worker نظملي: تثبيت التطبيق (beforeinstallprompt) + أوفلاين آمن.
//
// ما يُخزَّن (أصول عامة ثابتة فقط):
//   - صفحة الأوفلاين /offline.html وأصول الهوية /brand/* وأيقونات التثبيت
//     وملف التطبيق /manifest.webmanifest (precache وقت التثبيت).
//   - أصول البناء المُبصّمة /_next/static/* (JS/CSS/خطوط next/font) عند
//     أول طلب ناجح — أسماؤها تحمل بصمة المحتوى فلا تَقدُم.
// ما لا يُخزَّن أبدًا:
//   - أي صفحة HTML (تنقّل شبكة-أولًا، والبديل أوفلاين هو /offline.html فقط).
//   - /api/* (عدا أيقونات التثبيت العامة بالاسم) و/auth/* وطلبات RSC
//     و/_next/data/* وأي طلب غير GET أو يحمل Authorization أو Range.
//   - أي أصل من نطاق آخر (Supabase Storage: صور أسئلة/ملفات) وأي صورة
//     خارج /brand/*، وأي ردّ Cache-Control فيه no-store/private.
// التحديث لا يحبس إصدارًا قديمًا: skipWaiting + clients.claim فورًا،
// وكاشات مُصدَّرة برقم إصدار تُمسح القديمة منها عند التفعيل، والتنقّل
// شبكة-أولًا فالصفحة الجديدة تصل دائمًا، والهوية stale-while-revalidate.
// غيّر VERSION عند تغيير قائمة الـprecache أو منطق الكاش.
const VERSION = "v1-20261228";
const SHELL_CACHE = "nazemly-shell-" + VERSION;
const STATIC_CACHE = "nazemly-static-" + VERSION;
const CURRENT_CACHES = [SHELL_CACHE, STATIC_CACHE];
const OFFLINE_URL = "/offline.html";
const MAX_STATIC_ENTRIES = 160;

// أصول هوية/هيكل عامة فقط — لا صفحات حساب ولا بيانات.
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/brand/icon-192.png",
  "/brand/icon-512.png",
  "/brand/icon-512-maskable.png",
  "/brand/apple-touch-icon.png",
  "/brand/favicon-16.png",
  "/brand/favicon-32.png",
  "/brand/favicon-48.png",
  "/brand/mark.svg",
  "/brand/mark-small.svg",
  "/api/icon/192.png",
  "/api/icon/512.png",
  "/api/icon/maskable.png",
];

// أيقونات تثبيت عامة تُقدَّم من /api/icon — الاستثناء الوحيد من حظر /api.
const PUBLIC_ICON_RE = /^\/api\/icon\/(192|512|maskable)\.png$/;
const FONT_RE = /\.(?:woff2|woff|ttf|otf)$/i;

function isCacheableResponse(response) {
  if (!response || response.status !== 200 || response.type !== "basic") return false;
  const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
  if (cacheControl.includes("no-store") || cacheControl.includes("private")) return false;
  return true;
}

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  // صفحة الأوفلاين شرط أساسي؛ باقي الأصول أفضل جهد حتى لا يفشل التثبيت
  // كله بسبب أصل واحد.
  await cache.add(new Request(OFFLINE_URL, { cache: "reload" }));
  await Promise.allSettled(
    PRECACHE_URLS.filter((url) => url !== OFFLINE_URL).map((url) =>
      cache.add(new Request(url, { cache: "reload" }))
    )
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      await precacheShell();
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("nazemly-") && !CURRENT_CACHES.includes(key))
          .map((key) => caches.delete(key))
      );
      if (self.registration.navigationPreload) {
        try {
          await self.registration.navigationPreload.enable();
        } catch (e) {
          /* أفضل جهد */
        }
      }
      await self.clients.claim();
    })()
  );
});

async function trimStaticCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_STATIC_ENTRIES;
  for (let i = 0; i < excess; i += 1) {
    await cache.delete(keys[i]);
  }
}

// أصول بناء مُبصّمة: كاش-أولًا، وتُملأ من الشبكة عند أول طلب.
async function cacheFirstStatic(event) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  if (isCacheableResponse(response)) {
    const copy = response.clone();
    event.waitUntil(
      cache
        .put(event.request, copy)
        .then(() => trimStaticCache(cache))
        .catch(() => {})
    );
  }
  return response;
}

// هوية/أيقونات/خطوط عامة: الرد من الكاش فورًا والتحديث في الخلفية،
// فلا يعلق شعار أو خط قديم بعد أي تغيير.
async function staleWhileRevalidate(event) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(event.request);
  const network = fetch(event.request)
    .then((response) => {
      if (isCacheableResponse(response)) {
        return cache.put(event.request, response.clone()).then(() => response);
      }
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(network.catch(() => {}));
    return cached;
  }
  const response = await network;
  if (response) return response;
  throw new Error("offline and not cached: " + event.request.url);
}

// تنقّل: شبكة-أولًا دائمًا ولا يُخزَّن أي HTML؛ عند انقطاع الشبكة تظهر
// صفحة الأوفلاين الصريحة بدل أي نسخة قديمة من صفحة حساب.
async function networkFirstNavigation(event) {
  try {
    const preload = event.preloadResponse ? await event.preloadResponse : null;
    if (preload) return preload;
    return await fetch(event.request);
  } catch (e) {
    const cache = await caches.open(SHELL_CACHE);
    const offline = await cache.match(OFFLINE_URL);
    if (offline) return offline;
    return new Response(
      "<!doctype html><html lang=\"ar\" dir=\"rtl\"><meta charset=\"utf-8\">" +
        "<title>نظملي — غير متصل</title>" +
        "<body style=\"font-family:system-ui,sans-serif;text-align:center;padding:3rem 1rem\">" +
        "<h1>أنت غير متصل بالإنترنت</h1><p>اتأكد من الاتصال وحاول تاني.</p></body></html>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
}

// صفحة الأوفلاين نفسها: شبكة-أولًا مع تحديث نسختها المخزنة.
async function networkFirstOfflinePage(event) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(event.request);
    if (isCacheableResponse(response)) {
      event.waitUntil(cache.put(OFFLINE_URL, response.clone()).catch(() => {}));
    }
    return response;
  } catch (e) {
    const cached = await cache.match(OFFLINE_URL);
    if (cached) return cached;
    throw e;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // غير GET (إرسال إجابات/دفع/تسجيل…) لا يمر بالكاش إطلاقًا.
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }

  // نطاق آخر (Supabase وغيره): شبكة فقط، بلا اعتراض ولا تخزين.
  if (url.origin !== self.location.origin) return;

  // طلبات مصادقة/جزئية: شبكة فقط.
  if (request.headers.get("authorization") || request.headers.get("range")) return;

  const path = url.pathname;

  if (request.mode === "navigate") {
    if (path === OFFLINE_URL) {
      event.respondWith(networkFirstOfflinePage(event));
    } else {
      event.respondWith(networkFirstNavigation(event));
    }
    return;
  }

  // بيانات حية: API (عدا أيقونات التثبيت العامة)، مصادقة، RSC، بيانات Next.
  const isPublicIcon = PUBLIC_ICON_RE.test(path);
  if (
    (path.startsWith("/api/") && !isPublicIcon) ||
    path.startsWith("/auth/") ||
    path.startsWith("/_next/data/") ||
    url.searchParams.has("_rsc") ||
    request.headers.get("rsc") ||
    request.headers.get("next-router-state-tree") ||
    request.headers.get("next-router-prefetch")
  ) {
    return;
  }

  // أصول بناء مُبصّمة (JS/CSS/خطوط/وسائط الهيكل).
  if (path.startsWith("/_next/static/")) {
    event.respondWith(cacheFirstStatic(event));
    return;
  }

  // هوية وأيقونات وخطوط عامة وملف التطبيق.
  if (
    path.startsWith("/brand/") ||
    path === "/favicon.ico" ||
    path === "/manifest.webmanifest" ||
    isPublicIcon ||
    FONT_RE.test(path)
  ) {
    event.respondWith(staleWhileRevalidate(event));
    return;
  }

  // كل ما عدا ذلك (صور أسئلة، ملفات، أي محتوى آخر): شبكة فقط.
});

// إشعارات الويب: لا اشتراك إلا بضغطة صريحة من المستخدم في الإعدادات،
// والإشعار بيظهر بس لحدث حقيقي (نتيجة/واجب/إعلان) وصل من الخادم.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "نظملي";
  const body = typeof data.body === "string" ? data.body : "";
  // مسار داخلي فقط: أي رابط خارجي أو مزدوج الشرطة يتحول للرئيسية.
  let url = "/";
  if (typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//")) {
    url = data.url;
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: "/brand/icon-512.png",
      badge: "/brand/icon-192.png",
      image: "/brand/og-image.png",
      dir: "rtl",
      lang: "ar",
      tag: typeof data.tag === "string" && data.tag ? data.tag : "nazemly",
      renotify: true,
      requireInteraction: false,
      timestamp: Date.now(),
      vibrate: [120, 60, 120],
      actions: [{ action: "open", title: "افتح دلوقتي" }],
      data: { url: url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            if ("navigate" in client) client.navigate(url).catch(() => {});
            return client.focus();
          }
        }
        return self.clients.openWindow(url);
      })
  );
});

// المتصفح بدّل الاشتراك: نعيد الاشتراك بنفس المفتاح العام ونحدّث الخادم
// بنفس جلسة المستخدم؛ لو فشل، المستخدم يقدر يفعّل تاني من الإعدادات.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const old = event.oldSubscription;
        const key = old && old.options ? old.options.applicationServerKey : null;
        if (!key) return;
        const subscription =
          event.newSubscription ||
          (await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          }));
        await fetch("/api/push/subscribe", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch (e) {
        /* أفضل جهد */
      }
    })()
  );
});
