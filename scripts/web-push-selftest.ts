/**
 * اختبار ذاتي لتشفير Web Push وتوقيع VAPID — بلا شبكة ولا قاعدة.
 * التشغيل: npx tsx scripts/web-push-selftest.ts
 *
 * بيولّد اشتراكًا محليًا (مفاتيح متصفح وهمية) ويشفّر حمولة، وبعدين
 * يفك التشفير بالمفتاح الخاص المقابل بنفس خطوات RFC 8291 من جهة
 * المتصفح. نجاح الفك يثبت إن خدمة دفع حقيقية هتقدر توصل الحمولة.
 */
import assert from "node:assert/strict";
import {
  createDecipheriv,
  createECDH,
  createHmac,
  createPublicKey,
  randomBytes,
  verify as cryptoVerify,
} from "node:crypto";
import {
  base64UrlDecode,
  base64UrlEncode,
  encryptPushPayload,
  vapidAuthorization,
} from "../src/lib/web-push-crypto";

function hkdfExtract(salt: Buffer, ikm: Buffer): Buffer {
  return createHmac("sha256", salt).update(ikm).digest();
}
function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const blocks: Buffer[] = [];
  let previous = Buffer.alloc(0);
  let produced = 0;
  for (let counter = 1; produced < length; counter += 1) {
    previous = createHmac("sha256", prk)
      .update(Buffer.concat([previous, info, Buffer.from([counter])]))
      .digest();
    blocks.push(previous);
    produced += previous.length;
  }
  return Buffer.concat(blocks).subarray(0, length);
}

// اشتراك متصفح وهمي
const ua = createECDH("prime256v1");
const uaPublic = ua.generateKeys();
const authSecret = randomBytes(16);
const payload = Buffer.from(
  JSON.stringify({ title: "نتيجتك جاهزة", body: "افتح النتائج", url: "/student/results" }),
  "utf8"
);

const body = encryptPushPayload(
  { p256dh: base64UrlEncode(uaPublic), auth: base64UrlEncode(authSecret) },
  payload
);

// فك من جهة المتصفح: salt|rs|idlen|as_public|ciphertext
const salt = body.subarray(0, 16);
const recordSize = body.readUInt32BE(16);
const idLength = body.readUInt8(20);
assert.equal(recordSize, 4096);
assert.equal(idLength, 65);
const asPublic = body.subarray(21, 21 + idLength);
const ciphertext = body.subarray(21 + idLength);

const sharedSecret = ua.computeSecret(asPublic);
const prkKey = hkdfExtract(authSecret, sharedSecret);
const keyInfo = Buffer.concat([
  Buffer.from("WebPush: info\0", "utf8"),
  uaPublic,
  asPublic,
]);
const ikm = hkdfExpand(prkKey, keyInfo, 32);
const prk = hkdfExtract(salt, ikm);
const cek = hkdfExpand(prk, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16);
const nonce = hkdfExpand(prk, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12);
const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
const padded = Buffer.concat([
  decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
  decipher.final(),
]);
assert.equal(padded[padded.length - 1], 2, "فاصل الحشو الأخير");
assert.deepEqual(padded.subarray(0, padded.length - 1), payload);
console.log("ok - RFC8291 aes128gcm roundtrip");

// VAPID: توليد زوج محلي والتحقق من التوقيع بالمفتاح العام
const vapid = createECDH("prime256v1");
const vapidPublic = vapid.generateKeys();
const vapidPrivate = vapid.getPrivateKey();
const header = vapidAuthorization("https://push.example.com/send/abc", {
  publicKey: base64UrlEncode(vapidPublic),
  privateKey: base64UrlEncode(vapidPrivate),
  subject: "mailto:support@example.com",
});
const match = header.match(/^vapid t=([^,]+), k=(.+)$/);
assert.ok(match, "صيغة ترويسة VAPID");
const [, jwt, k] = match;
assert.equal(k, base64UrlEncode(vapidPublic));
const [jwtHeader, jwtPayload, jwtSignature] = jwt.split(".");
assert.deepEqual(JSON.parse(base64UrlDecode(jwtHeader).toString()), {
  typ: "JWT",
  alg: "ES256",
});
const claims = JSON.parse(base64UrlDecode(jwtPayload).toString());
assert.equal(claims.aud, "https://push.example.com");
assert.equal(claims.sub, "mailto:support@example.com");
assert.ok(claims.exp > Math.floor(Date.now() / 1000));
const publicKeyObject = createPublicKey({
  key: {
    kty: "EC",
    crv: "P-256",
    x: base64UrlEncode(vapidPublic.subarray(1, 33)),
    y: base64UrlEncode(vapidPublic.subarray(33, 65)),
  },
  format: "jwk",
});
assert.ok(
  cryptoVerify(
    "sha256",
    Buffer.from(`${jwtHeader}.${jwtPayload}`),
    { key: publicKeyObject, dsaEncoding: "ieee-p1363" },
    base64UrlDecode(jwtSignature)
  ),
  "توقيع ES256 صالح"
);
console.log("ok - VAPID ES256 JWT");

// مفاتيح اشتراك تالفة تُرفض
assert.throws(() =>
  encryptPushPayload({ p256dh: base64UrlEncode(randomBytes(10)), auth: base64UrlEncode(authSecret) }, payload)
);
console.log("ok - invalid subscription keys rejected");
console.log("web-push selftest: all passed");
