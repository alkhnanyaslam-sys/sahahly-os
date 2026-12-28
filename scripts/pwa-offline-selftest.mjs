/**
 * اختبار ذاتي لمنطق كاش PWA الأوفلاين — بلا شبكة ولا متصفح.
 * التشغيل: node scripts/pwa-offline-selftest.mjs
 *
 * بيحمّل public/sw.js في vm بمحاكاة caches/fetch ويثبت:
 * precache للهيكل والهوية فقط، تنقّل شبكة-أولًا بلا تخزين HTML وبديله
 * صفحة الأوفلاين، حظر API/RSC/غير GET/النطاقات الأخرى/صور الأسئلة،
 * كاش-أولًا لأصول /_next/static المُبصّمة، وSWR للهوية، ومسح الكاشات
 * القديمة عند التفعيل، وبقاء معالجات push كما هي.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ORIGIN = "https://nazemly.test";
const swSource = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const offlineHtml = readFileSync(new URL("../public/offline.html", import.meta.url), "utf8");

// --- صفحة الأوفلاين: عربية صريحة، بلا أي مورد خارجي ---
assert.match(offlineHtml, /lang="ar" dir="rtl"/);
assert.match(offlineHtml, /غير متصل بالإنترنت/);
assert.match(offlineHtml, /لا تُخزَّن أوفلاين/);
assert.match(offlineHtml, /id="retry"/);
assert.doesNotMatch(offlineHtml, /https?:\/\//, "offline page must not load external resources");

// --- محاكاة بيئة الـservice worker ---
function basicResponse(body, init = {}) {
  const response = new Response(body, init);
  Object.defineProperty(response, "type", { value: "basic" });
  return response;
}

class SwRequest extends Request {
  constructor(input, init) {
    if (typeof input === "string" && input.startsWith("/")) input = ORIGIN + input;
    super(input, init);
  }
}

const normalize = (input) => {
  const raw = typeof input === "string" ? input : input.url;
  return new URL(raw, ORIGIN).href;
};

class MockCache {
  constructor() {
    this.store = new Map();
  }
  async match(request) {
    const hit = this.store.get(normalize(request));
    if (!hit) return undefined;
    return basicResponse(hit.body, { status: hit.status, headers: hit.headers });
  }
  async put(request, response) {
    this.store.set(normalize(request), {
      body: await response.clone().text(),
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
    });
  }
  async add(request) {
    const response = await fetchMock(request);
    if (!response.ok) throw new Error("precache failed: " + normalize(request));
    await this.put(request, response);
  }
  async keys() {
    return [...this.store.keys()].map((url) => ({ url }));
  }
  async delete(request) {
    return this.store.delete(normalize(request));
  }
  paths() {
    return [...this.store.keys()].map((url) => new URL(url).pathname).sort();
  }
}

const cacheStores = new Map();
const cachesMock = {
  async open(name) {
    if (!cacheStores.has(name)) cacheStores.set(name, new MockCache());
    return cacheStores.get(name);
  },
  async keys() {
    return [...cacheStores.keys()];
  },
  async delete(name) {
    return cacheStores.delete(name);
  },
  async match(request) {
    for (const cache of cacheStores.values()) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    return undefined;
  },
};

let online = true;
const fetchCounts = new Map();
const bodyOverrides = new Map();
async function fetchMock(request) {
  const url = new URL(normalize(request));
  fetchCounts.set(url.pathname, (fetchCounts.get(url.pathname) || 0) + 1);
  if (!online) throw new TypeError("fetch failed (offline)");
  if (url.pathname === "/_next/static/chunks/no-store.js") {
    return basicResponse("secret-ish", { headers: { "cache-control": "no-store" } });
  }
  const body = bodyOverrides.get(url.pathname) ?? `body:${url.pathname}`;
  return basicResponse(body, {
    headers: { "content-type": url.pathname.endsWith(".html") ? "text/html" : "application/octet-stream" },
  });
}

const listeners = new Map();
let skipWaitingCalled = false;
let claimCalled = false;
const selfMock = {
  addEventListener(type, handler) {
    listeners.set(type, handler);
  },
  async skipWaiting() {
    skipWaitingCalled = true;
  },
  clients: {
    async claim() {
      claimCalled = true;
    },
    async matchAll() {
      return [];
    },
    async openWindow() {},
  },
  registration: {
    navigationPreload: { async enable() {} },
    async showNotification() {},
    pushManager: { async subscribe() {} },
  },
  location: { origin: ORIGIN },
};

const context = vm.createContext({
  self: selfMock,
  caches: cachesMock,
  fetch: fetchMock,
  Request: SwRequest,
  Response,
  URL,
  console,
});
vm.runInContext(swSource, context, { filename: "public/sw.js" });

for (const type of ["install", "activate", "fetch", "push", "notificationclick", "pushsubscriptionchange"]) {
  assert.ok(listeners.has(type), `missing ${type} listener`);
}

function makeEvent(request) {
  return {
    request,
    preloadResponse: undefined,
    waitUntilPromises: [],
    responsePromise: null,
    waitUntil(promise) {
      this.waitUntilPromises.push(Promise.resolve(promise));
    },
    respondWith(promise) {
      this.responsePromise = Promise.resolve(promise);
    },
    async settle() {
      await Promise.allSettled(this.waitUntilPromises);
    },
  };
}

function fakeRequest(path, { method = "GET", mode = "cors", headers = {} } = {}) {
  const url = path.startsWith("http") ? path : ORIGIN + path;
  return { url, method, mode, headers: new Headers(headers) };
}

async function dispatchFetch(request) {
  const event = makeEvent(request);
  listeners.get("fetch")(event);
  if (!event.responsePromise) return { intercepted: false, event };
  const response = await event.responsePromise;
  await event.settle();
  return { intercepted: true, response, event };
}

const allCachedPaths = () =>
  [...cacheStores.values()].flatMap((cache) => cache.paths());

// --- التثبيت: precache هيكل/هوية فقط ---
{
  const event = makeEvent(undefined);
  listeners.get("install")(event);
  await event.settle();
  assert.ok(skipWaitingCalled, "install must skipWaiting (no trapped old version)");
  const shellName = [...cacheStores.keys()].find((k) => k.startsWith("nazemly-shell-"));
  assert.ok(shellName, "shell cache created");
  const paths = cacheStores.get(shellName).paths();
  for (const expected of [
    "/offline.html",
    "/manifest.webmanifest",
    "/brand/icon-192.png",
    "/brand/icon-512.png",
    "/brand/mark.svg",
    "/api/icon/192.png",
    "/api/icon/maskable.png",
  ]) {
    assert.ok(paths.includes(expected), `precache missing ${expected}`);
  }
  for (const path of paths) {
    assert.ok(
      path === "/offline.html" ||
        path === "/manifest.webmanifest" ||
        path.startsWith("/brand/") ||
        /^\/api\/icon\/(192|512|maskable)\.png$/.test(path),
      `precache must not contain ${path}`
    );
  }
}

// --- التفعيل: مسح كاشات نظملي القديمة فقط ---
{
  cacheStores.set("nazemly-shell-v0-old", new MockCache());
  cacheStores.set("nazemly-static-v0-old", new MockCache());
  cacheStores.set("other-app-cache", new MockCache());
  const event = makeEvent(undefined);
  listeners.get("activate")(event);
  await event.settle();
  assert.ok(claimCalled, "activate must clients.claim()");
  assert.ok(!cacheStores.has("nazemly-shell-v0-old"), "old shell cache deleted");
  assert.ok(!cacheStores.has("nazemly-static-v0-old"), "old static cache deleted");
  assert.ok(cacheStores.has("other-app-cache"), "foreign caches untouched");
}

// --- تنقّل أونلاين: شبكة دائمًا، ولا يُخزَّن أي HTML حساب ---
{
  const { intercepted, response } = await dispatchFetch(
    fakeRequest("/student", { mode: "navigate" })
  );
  assert.ok(intercepted);
  assert.equal(await response.text(), "body:/student");
  assert.ok(!allCachedPaths().includes("/student"), "account HTML must never be cached");
}

// --- تنقّل أوفلاين: صفحة الأوفلاين الصريحة، لا نسخة قديمة ---
{
  online = false;
  const { response } = await dispatchFetch(fakeRequest("/student/quiz", { mode: "navigate" }));
  assert.equal(await response.text(), "body:/offline.html");
  online = true;
}

// --- ما لا يُعترض ولا يُخزَّن أبدًا ---
for (const [label, request] of [
  ["API questions", fakeRequest("/api/question-bank?subject=biology")],
  ["API answers POST", fakeRequest("/api/quiz/answers", { method: "POST" })],
  ["auth callback", fakeRequest("/auth/callback?code=x")],
  ["RSC payload", fakeRequest("/student?_rsc=abc", { headers: { rsc: "1" } })],
  ["Next data", fakeRequest("/_next/data/build/student.json")],
  ["cross-origin storage image", fakeRequest("https://xyz.supabase.co/storage/v1/object/public/q/1.png")],
  ["same-origin question image", fakeRequest("/images/question-figure-1.png")],
  ["pdf worker (reading)", fakeRequest("/pdf.worker.min.mjs")],
  ["authorized static", fakeRequest("/_next/static/chunks/app.js", { headers: { authorization: "Bearer x" } })],
  ["range request", fakeRequest("/_next/static/media/font.woff2", { headers: { range: "bytes=0-99" } })],
]) {
  const { intercepted } = await dispatchFetch(request);
  assert.equal(intercepted, false, `${label} must be network-only`);
}
assert.ok(
  !allCachedPaths().some((p) => p.startsWith("/api/") && !/^\/api\/icon\//.test(p)),
  "no API data in any cache"
);

// --- أصول بناء مُبصّمة: كاش-أولًا (JS + خط) ---
for (const path of ["/_next/static/chunks/app-abc123.js", "/_next/static/media/plex-arabic-def456.woff2"]) {
  const first = await dispatchFetch(fakeRequest(path));
  assert.equal(await first.response.text(), `body:${path}`);
  const second = await dispatchFetch(fakeRequest(path));
  assert.equal(await second.response.text(), `body:${path}`);
  assert.equal(fetchCounts.get(path), 1, `${path} second hit must come from cache`);
}

// --- رد no-store لا يُخزَّن حتى لو كان أصلًا ثابتًا ---
{
  const path = "/_next/static/chunks/no-store.js";
  await dispatchFetch(fakeRequest(path));
  await dispatchFetch(fakeRequest(path));
  assert.equal(fetchCounts.get(path), 2, "no-store response must not be cached");
  assert.ok(!allCachedPaths().includes(path));
}

// --- هوية: stale-while-revalidate (قديم فورًا، جديد في الخلفية) ---
{
  const path = "/brand/icon-192.png";
  bodyOverrides.set(path, "body:/brand/icon-192.png-v2");
  const { response } = await dispatchFetch(fakeRequest(path));
  assert.equal(await response.text(), `body:${path}`, "SWR serves cached identity immediately");
  const shellName = [...cacheStores.keys()].find((k) => k.startsWith("nazemly-shell-"));
  const updated = await cacheStores.get(shellName).match(path);
  assert.equal(await updated.text(), "body:/brand/icon-192.png-v2", "SWR refreshes cache in background");
  bodyOverrides.delete(path);
}

console.log("pwa-offline-selftest: OK");
console.log("cached paths:", [...new Set(allCachedPaths())].sort().join(", "));
