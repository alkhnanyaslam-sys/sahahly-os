import fs from 'node:fs';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const { createCanvas } = await import('@napi-rs/canvas');
const [,, file, from, to, outdir] = process.argv;
const data = new Uint8Array(fs.readFileSync(file));
const task = pdfjs.getDocument({ data, useWorkerFetch:false, isEvalSupported:false, disableFontFace:true });
const doc = await task.promise;
const a = Math.max(1, parseInt(from)), b = Math.min(doc.numPages, parseInt(to));
console.log('pages in file', doc.numPages, 'rendering', a, '-', b);
for (let n=a;n<=b;n++){
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 2.2 });
  const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, canvas }).promise;
  fs.writeFileSync(`${outdir}/p${String(n).padStart(2,'0')}.png`, canvas.toBuffer('image/png'));
  page.cleanup();
}
if (typeof task.destroy==='function') await task.destroy();
console.log('done');
