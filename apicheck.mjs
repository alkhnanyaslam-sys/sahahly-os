import { spawn } from "node:child_process";
import fs from "node:fs";
const PORT=9337, APP="http://localhost:3010";
const chrome=spawn("/usr/bin/google-chrome",["--headless=new","--disable-gpu","--no-sandbox",`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/a-${Date.now()}`,"about:blank"],{stdio:"ignore"});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
let wsUrl; for(let i=0;i<40;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/list`);const l=await r.json();const p=l.find(t=>t.type==="page");if(p?.webSocketDebuggerUrl){wsUrl=p.webSocketDebuggerUrl;break;}}catch{}await sleep(250);}
const ws=new WebSocket(wsUrl); await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
let id=0;const pending=new Map();
ws.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}};
const send=(method,params={})=>new Promise((res,rej)=>{const mid=++id;pending.set(mid,m=>m.error?rej(new Error(JSON.stringify(m.error))):res(m.result));ws.send(JSON.stringify({id:mid,method,params}));});
const ev=async(x)=>{const r=await send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)return {err:r.exceptionDetails.exception?.description};return r.result.value;};
await send("Page.enable");await send("Runtime.enable");
await send("Page.navigate",{url:APP+"/login"});await sleep(3000);
const c=JSON.parse(fs.readFileSync("/tmp/demo.json","utf8"));
await ev(`(()=>{const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value').set;s.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));};const ins=[...document.querySelectorAll('input')];set(ins.find(i=>i.type==='email')||ins[0],${JSON.stringify(c.email)});set(document.querySelector('input[type=password]'),${JSON.stringify(c.password)});[...document.querySelectorAll('button')].find(b=>/تسجيل الدخول/.test(b.textContent||'')).click();return 1;})()`);
await sleep(4500);
await send("Page.navigate",{url:APP+"/dashboard/bank-paper"});await sleep(3000);
const out = await ev(`(async()=>{
  const body={subject:'الفيزياء', lesson_key:'الوحدة الأولى/التيار الكهربى وقانون أوم', count:1, total_marks:2, allow_figures:true, official_only:false, format:null};
  const r=await fetch('/api/teacher/bank/paper',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json();
  const withFigs=(j.questions||[]).filter(q=>q.has_figure||(q.figures&&q.figures.length));
  return {status:r.status, count:j.count, withFigs: withFigs.map(q=>({id:q.id, n:(q.figures||[]).length, url:(q.figures||[])[0]?.url?.slice(0,80)})), error:j.error};
})()`);
console.log(JSON.stringify(out).slice(0,600));
ws.close();chrome.kill();
