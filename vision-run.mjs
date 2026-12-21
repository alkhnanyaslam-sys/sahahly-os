import fs from 'node:fs';
const key = fs.readFileSync('/home/sandbox/.vault/google-ai-studio-api-key-6af61c/password','utf8').trim();
const { GoogleGenAI } = await import('@google/genai');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const { createCanvas } = await import('@napi-rs/canvas');
const data = new Uint8Array(fs.readFileSync(process.argv[2]));
const maxPages = parseInt(process.argv[3] || '3');
const t0 = Date.now();
const task = pdfjs.getDocument({ data, useSystemFonts:false, isEvalSupported:false, useWorkerFetch:false, disableFontFace:true });
const doc = await task.promise;
const ai = new GoogleGenAI({ apiKey: key });
const models = ['gemini-3.1-flash-lite','gemini-3.5-flash-lite','gemini-flash-latest'];
let calls=0, modelUsed='', pages=0; const texts=[];
for (let n=1;n<=Math.min(maxPages,doc.numPages);n++){
  const page=await doc.getPage(n); const vp=page.getViewport({scale:2});
  const canvas=createCanvas(Math.ceil(vp.width),Math.ceil(vp.height));
  await page.render({canvasContext:canvas.getContext('2d'),viewport:vp,canvas}).promise;
  const b64=canvas.toBuffer('image/png').toString('base64'); page.cleanup();
  let ok=false;
  for (const model of models){
    try{
      calls++;
      const r=await ai.models.generateContent({model, contents:[{role:'user',parts:[{text:'استخرج كل النص العربي في هذه الصفحة كما هو، سطرًا بسطر، بلا تعليق ولا ترجمة.'},{inlineData:{mimeType:'image/png',data:b64}}]}], config:{temperature:0,maxOutputTokens:2048}});
      const t=(r.text||'').trim();
      if(!t) throw new Error('empty');
      texts.push(t); modelUsed=model; ok=true; pages++; break;
    }catch(e){ console.log('  model',model,'fail:',String(e.message||e).slice(0,90)); }
  }
  if(!ok){ console.log('PAGE',n,'NO PROVIDER'); break; }
}
if (typeof task.destroy==='function') await task.destroy();
const ms=Date.now()-t0;
const all=texts.join('\n\n');
fs.writeFileSync('/tmp/vision_out.txt', all);
console.log(JSON.stringify({pages_done:pages, calls, model:modelUsed, ms, per_page_ms: pages?Math.round(ms/pages):0, chars: all.replace(/\s/g,'').length}));
console.log('SAMPLE:', all.replace(/\n/g,' ').slice(0,220));
