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
await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 2400, deviceScaleFactor: 1, mobile: false });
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

await goto(APP + "/dashboard/bank-entry");
await waitFor("!!document.querySelector('select')", "browser form");
await sleep(1500);
const api = await evaluate(`(async()=>{
  const b = await (await fetch('/api/teacher/bank/browse?subject=%D8%A7%D9%84%D9%83%D9%8A%D9%85%D9%8A%D8%A7%D8%A1&limit=100')).json();
  const langs = {}; let cross=0, kd=0, mag=0;
  for (const r of b.rows||[]) { langs[r.language||'null']=(langs[r.language||'null']||0)+1; if(r.cross_confirmed) cross++; if(r.check_status==='verified_key_defective') kd++; if(r.check_status==='verified_magnitude') mag++; }
  const p = await (await fetch('/api/teacher/bank/paper',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subject:'الكيمياء',count:20,total_marks:20,variants:1,allow_figures:false,official_only:false})})).json();
  const qs = (p.questions||[]).map(q=>q.question);
  const english = qs.filter(t=>/[a-zA-Z]/.test(t) && !/[\u0600-\u06FF]/.test(t)).length;
  return {browse_total:b.total, langs, cross, kd, mag, paper_status:200, paper_count:qs.length, paper_english:english};
})()`);
console.log(JSON.stringify(api));
await evaluate(`(() => { const setV=(el,v)=>{const s=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value').set;s.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}; const sel=document.querySelector('select'); setV(sel,'الكيمياء'); const b=[...document.querySelectorAll('button')].find(x=>/اعرض الأسئلة/.test(x.textContent||'')); b.click(); return true; })()`);
await sleep(3500);
const box = await evaluate(`(()=>{const s=[...document.querySelectorAll('section')].find(x=>/سؤال في البنك/.test(x.innerText||''));const r=s.getBoundingClientRect();return {y:r.y+ (s.nextElementSibling?0:0), text:(s.innerText||'').slice(0,120)};})()`);
console.log(JSON.stringify(box));
const clip = await evaluate(`(()=>{const arts=[...document.querySelectorAll('article')];if(!arts.length)return null;const a=arts[0].getBoundingClientRect();const b=arts[Math.min(3,arts.length-1)].getBoundingClientRect();return {x:Math.max(0,a.x-10), y:Math.max(0,a.y-10), width:Math.min(1080,a.width+20), height:(b.y+b.height)-a.y+20};})()`);
console.log("clip:", JSON.stringify(clip));
const shot = clip ? await send("Page.captureScreenshot", { format: "png", clip: {...clip, scale: 1} }) : await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync("/downloads/bank-browse-ministry.png", Buffer.from(shot.data, "base64"));
console.log("shot saved");
ws.close(); chrome.kill();
