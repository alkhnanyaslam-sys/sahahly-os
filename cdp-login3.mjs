import { spawn } from "node:child_process";
import fs from "node:fs";

const PORT = 9333;
const APP = process.env.APP || "http://localhost:3011";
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


await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Log.enable");
const events = [];
ws.addEventListener("message", (ev) => {
  let m; try { m = JSON.parse(ev.data); } catch { return; }
  if (m.method === "Network.responseReceived" && /auth\/v1\/token/.test(m.params?.response?.url || "")) events.push("TOKEN_RESP " + m.params.response.status + " " + m.params.response.url.slice(0, 60));
  if (m.method === "Network.loadingFailed") events.push("LOAD_FAIL " + (m.params?.errorText || "") + " " + (m.params?.type || ""));
  if (m.method === "Runtime.consoleAPICalled" && ["error","warning"].includes(m.params?.type)) events.push("CONSOLE " + m.params.type + " " + (m.params.args||[]).map(a => a.value || a.description || "").join(" ").slice(0, 160));
  if (m.method === "Runtime.exceptionThrown") events.push("EXCEPTION " + (m.params?.exceptionDetails?.exception?.description || "").slice(0, 160));
});
const creds = JSON.parse(fs.readFileSync("/tmp/demo.json", "utf8"));
await goto(APP + "/login");
let ok = false;
for (let i = 0; i < 40; i++) { ok = await evaluate("!!document.querySelector('input[type=password]')"); if (ok) break; await sleep(500); }
console.log("FORM_PRESENT:", ok);
if (!ok) { console.log("BODY:", (await evaluate("document.body.innerText")).slice(0, 300).replace(/\n/g, " | ")); console.log("EVENTS:", events.slice(-12).join(" || ")); ws.close(); chrome.kill(); }
else {
  await sleep(1500);
  await evaluate(`(() => {
    const set = (el, v) => { const s = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    const inputs = [...document.querySelectorAll('input')];
    const email = inputs.find(i => i.type === 'email') || inputs[0];
    const pass = document.querySelector('input[type=password]');
    set(email, ${JSON.stringify(creds.email)}); set(pass, ${JSON.stringify(creds.password)});
    const btn = [...document.querySelectorAll('button')].find(b => /تسجيل الدخول/.test(b.textContent || ''));
    btn.click(); return true;
  })()`);
  for (const t of [3000, 5000, 8000]) {
    await sleep(t);
    console.log("t+" + t, await evaluate("location.pathname"), "|", (await evaluate("document.body.innerText")).slice(0, 120).replace(/\n/g, " | "));
  }
  console.log("EVENTS:", events.slice(-15).join(" || "));
  fs.writeFileSync("/downloads/live-dashboard.png", Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  console.log("COOKIES:", await evaluate("document.cookie.split('; ').map(c=>c.split('=')[0]).join(',')"));
  ws.close(); chrome.kill();
}
