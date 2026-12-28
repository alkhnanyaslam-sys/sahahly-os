// Service worker نظملي: وجوده شرط عشان كروم يعرض تثبيت التطبيق
// المباشر (beforeinstallprompt) على أندرويد والكمبيوتر.
// مفيش تخزين مؤقت للصفحات أو البيانات: كل طلب بيروح للشبكة على طول،
// عشان ما تظهرش نسخ قديمة ولا تتأثر الجلسات والبيانات الحية.
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  event.respondWith(fetch(event.request));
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
      icon: "/brand/icon-192.png",
      badge: "/brand/icon-192.png",
      dir: "rtl",
      lang: "ar",
      tag: typeof data.tag === "string" && data.tag ? data.tag : "nazemly",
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
