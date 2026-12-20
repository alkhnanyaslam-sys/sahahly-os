import { spawn } from "node:child_process";
import fs from "node:fs";

const PORT = 9333;
const APP = "http://localhost:3011";
const chrome = spawn("/usr/bin/google-chrome", [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cprof-${Date.now()}`, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("chrome not up");
}

const wsUrl = await targets();
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
};
function send(method, params = {}) {
  const mid = ++id;
  return new Promise((res, rej) => {
    pending.set(mid, (m) => (m.error ? rej(new Error(method + ": " + JSON.stringify(m.error))) : res(m.result)));
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("js: " + JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails));
  return r.result.value;
}
async function goto(url) {
  await send("Page.navigate", { url });
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    const ready = await evaluate("document.readyState").catch(() => "loading");
    if (ready === "complete") return;
  }
}
async function waitFor(expr, label, tries = 80) {
  for (let i = 0; i < tries; i++) {
    const v = await evaluate(expr).catch(() => false);
    if (v) return v;
    await sleep(250);
  }
  throw new Error("timeout waiting for " + label);
}

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setEmulatedMedia", { media: "print" });
await goto(APP + "/login");
await waitFor("!!document.querySelector('input[type=password]')", "login form");
await sleep(2000);
const creds = JSON.parse(fs.readFileSync("/tmp/demo.json", "utf8"));
for (let attempt = 1; attempt <= 3; attempt++) {
  await goto(APP + "/login");
  await waitFor("!!document.querySelector('input[type=password]')", "login form " + attempt);
  await sleep(2500);
  await evaluate(`(() => {
    const set = (el, v) => { const s = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    const inputs = [...document.querySelectorAll('input')];
    const email = inputs.find(i => i.type === 'email') || inputs.find(i => i.type === 'text') || inputs[0];
    const pass = document.querySelector('input[type=password]');
    set(email, ${JSON.stringify(creds.email)});
    set(pass, ${JSON.stringify(creds.password)});
    const btn = [...document.querySelectorAll('button')].find(b => /تسجيل الدخول/.test(b.textContent || ''));
    btn.click();
    return true;
  })()`);
  await sleep(4000);
  const path = await evaluate("location.pathname");
  console.log("attempt", attempt, "->", path);
  if (path.startsWith("/dashboard")) break;
  console.log("body:", (await evaluate("document.body.innerText")).slice(0, 200).replace(/\n/g, " | "));
  await goto(APP + "/login");
  await sleep(2000);
}
await waitFor("location.pathname.startsWith('/dashboard')", "dashboard after login");
console.log("signed in:", await evaluate("location.pathname"));

await goto(APP + "/dashboard/bank-paper");
await waitFor("!!document.querySelector('select')", "paper form");
const result = await evaluate(`(() => {
  const setV = (el, v) => { const s = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const labelOf = (needle) => [...document.querySelectorAll('label')].find(l => (l.textContent || '').includes(needle));
  const subjectSelect = document.querySelector('select');
  setV(subjectSelect, 'الكيمياء');
  const lesson = document.querySelector('input[placeholder*="مفاتيح الدروس"]') || labelOf('الدرس').querySelector('input');
  setV(lesson, 'TEST-parts-proof');
  const count = labelOf('عدد الأسئلة').querySelector('input'); setV(count, '10');
  const marks = labelOf('الدرجة الكلية').querySelector('input'); setV(marks, '2');
  const figBox = [...document.querySelectorAll('input[type=checkbox]')].find(c => (c.closest('label')?.textContent || '').includes('اسمح بأسئلة فيها شكل'));
  if (figBox && !figBox.checked) figBox.click();
  return { subject: subjectSelect.value, count: count.value, marks: marks.value };
})()`);
console.log("form set:", JSON.stringify(result));
await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => /اعمل الورقة|ابن|ورقة/.test(x.textContent || '')); if (!b) return 'no button'; b.click(); return b.textContent.trim(); })()`).then((v) => console.log("clicked:", v));
await sleep(3000);
await waitFor("document.body.innerText.includes('درجة')", "paper rows");
// الصور لازم تكون اتحمّلت قبل الطباعة، وإلا الورقة تطبع من غير الشكل.
for (let i = 0; i < 40; i++) {
  const pending = await evaluate("[...document.images].filter(im => !im.complete || im.naturalWidth === 0).length").catch(() => 0);
  if (pending === 0) break;
  await sleep(250);
}
console.log("images loaded:", await evaluate("[...document.images].map(im => im.naturalWidth + 'x' + im.naturalHeight).join(',')"));
const summary = await evaluate(`(() => {
  const t = document.body.innerText;
  const qs = [...document.querySelectorAll('[class*=border]')].length;
  return { hasShortfall: t.includes('البنك مفيهوش'), len: t.length, head: t.slice(0, 400) };
})()`);
console.log("page:", JSON.stringify(summary).slice(0, 700));
console.log("MIXED_ABSENT:", !(await evaluate("document.body.innerText")).includes("2 × 10−5 T"));
console.log("CHEM_PRESENT:", (await evaluate("document.body.innerText")).includes("تركيز المحلول"));
console.log("PARTS_PRESENT:", (await evaluate("document.body.innerText")).includes("عدد مولات الراسب"));
console.log("PART_LABELS:", await evaluate("(() => { const o=document.querySelector('ol.pr-6'); return o? o.innerText.replace(/\\n/g,' | ').slice(0,160) : 'none'; })()"));
console.log("KATEX:", await evaluate("document.querySelectorAll('.katex').length"));
console.log("NOTE:", await evaluate("(document.body.innerText.match(/الاختيار رقم [0-9]+ فيه رموز علمية[^\\n]*/)||[''])[0]"));

const m = await evaluate(`(() => {
  const de = document.documentElement;
  const cards = [...document.querySelectorAll('article, [class*=card], [class*=rounded]')].map(el => { const r = el.getBoundingClientRect(); return { tag: el.tagName, cls: (el.className||'').toString().slice(0,40), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), sw: el.scrollWidth, cw: el.clientWidth }; }).filter(c => c.w > 200);
  const over = [...document.querySelectorAll('*')].filter(el => el.scrollWidth - el.clientWidth > 2).slice(0,5).map(el => ({ tag: el.tagName, cls: (el.className||'').toString().slice(0,50), sw: el.scrollWidth, cw: el.clientWidth }));
  return { innerWidth: window.innerWidth, scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, scrollHeight: de.scrollHeight, cards: cards.slice(0,6), overflowX: over };
})()`);
console.log("MEASURE:", JSON.stringify(m, null, 1).slice(0, 2000));
const W = Math.max(m.scrollWidth, m.innerWidth);
const H = m.scrollHeight;
fs.writeFileSync("/downloads/parts-full-width.png", Buffer.from((await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: H, scale: 1 } })).data, "base64"));
const pdf = await send("Page.printToPDF", { printBackground: true, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.25, marginBottom: 0.25, marginLeft: 0.3, marginRight: 0.3 });
fs.writeFileSync("/downloads/parts-proof.pdf", Buffer.from(pdf.data, "base64"));
console.log("saved png+pdf", W, H);
ws.close();
chrome.kill();
