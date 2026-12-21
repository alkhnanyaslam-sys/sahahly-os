import fs from 'node:fs';
const key = fs.readFileSync('/home/sandbox/.vault/google-ai-studio-api-key-6af61c/password','utf8').trim();
const { GoogleGenAI } = await import('@google/genai');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const { createCanvas } = await import('@napi-rs/canvas');
const data = new Uint8Array(fs.readFileSync(process.argv[2]));
const maxPages = parseInt(process.argv[3] || '8');
const t0 = Date.now();
const task = pdfjs.getDocument({ data, useSystemFonts:false, isEvalSupported:false, useWorkerFetch:false, disableFontFace:true });
const doc = await task.promise;
const ai = new GoogleGenAI({ apiKey: key });
const models=['gemini-3.1-flash-lite','gemini-3.5-flash-lite','gemini-flash-latest'];
const total=Math.min(maxPages,doc.numPages);
let calls=0, model=''; const results=new Array(total).fill('');
let next=1;
const worker=async()=>{
  while(next<=total){
    const n=next; next++;
    const page=await doc.getPage(n); const vp=page.getViewport({scale:2});
    const canvas=createCanvas(Math.ceil(vp.width),Math.ceil(vp.height));
    await page.render({canvasContext:canvas.getContext('2d'),viewport:vp,canvas}).promise;
    const b64=canvas.toBuffer('image/png').toString('base64'); page.cleanup();
    for(const m of models){
      try{ calls++;
        const r=await ai.models.generateContent({model:m,contents:[{role:'user',parts:[{text:'استخرج كل النص العربي في هذه الصفحة كما هو، سطرًا بسطر، بلا تعليق ولا ترجمة.'},{inlineData:{mimeType:'image/png',data:b64}}]}],config:{temperature:0,maxOutputTokens:2048}});
        const t=(r.text||'').trim(); if(!t) throw new Error('empty');
        results[n-1]=t; model=m; break;
      }catch(e){ console.log('page',n,m,'fail',String(e.message||e).slice(0,60)); }
    }
  }
};
await Promise.all([1,2,3,4].map(()=>worker()));
if(typeof task.destroy==='function') await task.destroy();
const ms=Date.now()-t0;
const all=results.join('\n\n');
fs.writeFileSync('/tmp/vision_out8.txt', all);
console.log(JSON.stringify({pages:total, calls, model, ms, per_page_ms:Math.round(ms/total), chars:all.replace(/\s/g,'').length}));
console.log('SAMPLE:', all.replace(/\n/g,' ').slice(0,180));
