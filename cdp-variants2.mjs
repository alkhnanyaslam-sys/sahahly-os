import { spawn } from "node:child_process";
import fs from "node:fs";

const PORT = 9333;
const APP = "http://localhost:3010";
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
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 2000, deviceScaleFactor: 1, mobile: false });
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
await evaluate(`(() => {
  const setV = (el, v) => { const s = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const labelOf = (needle) => [...document.querySelectorAll('label')].find(l => (l.textContent || '').includes(needle));
  const subjectSelect = document.querySelector('select');
  setV(subjectSelect, 'الفيزياء');
  const lesson = document.querySelector('input[placeholder*="مفاتيح الدروس"]'); if (lesson) setV(lesson, 'الوحدة الأولى/الفصل الثالث');
  const count = labelOf('عدد الأسئلة').querySelector('input'); setV(count, '10');
  const marks = labelOf('الدرجة الكلية').querySelector('input'); setV(marks, '10');
  const v = labelOf('عدد النماذج').querySelector('select'); setV(v, '3');
  return v.value;
})()`).then(v => console.log("variants input:", v));
let found = false;
for (let attempt = 1; attempt <= 12 && !found; attempt++) {
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => /اعمل الورقة|ابن|ورقة/.test(x.textContent || '')); if (!b) return 'no button'; b.click(); return b.textContent.trim(); })()`);
  await sleep(3500);
  found = await evaluate("document.body.innerText.includes('النماذج هتغيّر أرقام')").catch(() => false);
  console.log("attempt", attempt, "changed-sheet:", found);
}
if (!found) { console.log("no changed sheet in 12 draws"); }
const info = await evaluate(`(() => {
  const secs = [...document.querySelectorAll('section')];
  const s = secs.find(x => /النماذج هتغيّر|النماذج في الورقة دي متطابقة/.test(x.innerText || ''));
  if (!s) return {found:false, text: document.body.innerText.slice(0,300)};
  const r = s.getBoundingClientRect();
  return {found:true, text: s.innerText, x:r.x, y:r.y, w:r.width, h:r.height, sheets: document.querySelectorAll('.print-sheet').length};
})()`);
console.log(JSON.stringify(info));
if (info.found) {
  const shot = await send("Page.captureScreenshot", { format: "png", clip: { x: Math.max(0,info.x-8), y: Math.max(0,info.y-8), width: Math.min(1200, info.w+16), height: info.h+16, scale: 1 } });
  fs.writeFileSync("/downloads/variants-count-line.png", Buffer.from(shot.data, "base64"));
  console.log("shot saved");
}
ws.close(); chrome.kill();
