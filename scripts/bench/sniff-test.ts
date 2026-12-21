import fs from "node:fs";
import { sniffUploadType, looksLikePdf } from "@/lib/storage-upload";

const files: Array<[string, string]> = [
  ["/downloads/testcorpus/inputs/01_book_p24_photo.jpg", "phone JPEG"],
  ["/downloads/testcorpus/inputs/06_book_p24_lowres_photo.jpg", "phone JPEG lowres"],
  ["/downloads/testcorpus/inputs/07_phone_scan_photos.pdf", "phone-scan PDF"],
  ["/downloads/testcorpus/pages/p24-024.png", "PNG render"],
];
for (const [path, label] of files) {
  const buf = fs.readFileSync(path);
  console.log(label.padEnd(20), JSON.stringify(sniffUploadType(buf)), "bytes", buf.length);
}
// synthetic HEIC header
const heic = Buffer.concat([Buffer.from([0,0,0,0x18]), Buffer.from("ftypheic"), Buffer.alloc(20)]);
console.log("HEIC header".padEnd(20), JSON.stringify(sniffUploadType(heic)));
console.log("garbage".padEnd(20), JSON.stringify(sniffUploadType(Buffer.from("hello world"))));
console.log("empty".padEnd(20), JSON.stringify(sniffUploadType(Buffer.alloc(0))));
console.log("pdf helper".padEnd(20), looksLikePdf(fs.readFileSync("/downloads/testcorpus/inputs/07_phone_scan_photos.pdf")));
