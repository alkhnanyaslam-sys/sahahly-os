import fs from 'node:fs';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const data = new Uint8Array(fs.readFileSync(process.argv[2]));
const task = pdfjs.getDocument({ data, useSystemFonts:false, isEvalSupported:false, useWorkerFetch:false, disableFontFace:true });
const doc = await task.promise;
let text='';
const total = Math.min(doc.numPages, 60);
for (let n=1;n<=total;n++){ const p=await doc.getPage(n); const c=await p.getTextContent(); text += c.items.map(i=>typeof i.str==='string'?i.str:'').join(' ')+'\n\n'; p.cleanup(); }
if (typeof task.destroy==='function') await task.destroy();
console.log(JSON.stringify({pages:doc.numPages, chars:text.replace(/\s/g,'').length, sample:text.slice(0,100)}));
