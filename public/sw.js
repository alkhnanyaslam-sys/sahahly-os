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
