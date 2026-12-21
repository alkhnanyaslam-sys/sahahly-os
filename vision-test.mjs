import fs from 'node:fs';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const { createCanvas } = await import('@napi-rs/canvas');
const data = new Uint8Array(fs.readFileSync(process.argv[2]));
const t0 = Date.now();
const task = pdfjs.getDocument({ data, useWorkerFetch:false, isEvalSupported:false, disableFontFace:true });
const doc = await task.promise;
const pages = Math.min(2, doc.numPages);
const out = [];
for (let n=1;n<=pages;n++){
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 2 });
  const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
  const png = canvas.toBuffer('image/png');
  out.push({ n, bytes: png.length, b64: png.toString('base64') });
  page.cleanup();
}
if (typeof task.destroy==='function') await task.destroy();
const ms = Date.now()-t0;
fs.writeFileSync('/tmp/pages.json', JSON.stringify({ ms, pages: out.map(o=>({n:o.n,bytes:o.bytes,b64:o.b64})) }));
console.log(JSON.stringify({ raster_ms: ms, per_page_ms: Math.round(ms/pages), sizes: out.map(o=>o.bytes) }));
