import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  randomBytes,
  sign as cryptoSign,
} from "node:crypto";

/**
 * تشفير Web Push النقي (RFC 8291 aes128gcm + RFC 8292 VAPID) —
 * بلا قاعدة ولا شبكة، قابل للاختبار الذاتي بفك التشفير بالمفتاح المقابل.
 */

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function base64UrlEncode(buffer: Buffer): string {
  return buffer.toString("base64url");
}

export function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value, "base64url");
}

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

/**
 * تشفير حمولة RFC 8291 (aes128gcm) لاشتراك واحد.
 * مُصدّرة للاختبار الذاتي (فك التشفير بالمفتاح المقابل يثبت الصحة).
 */
export function encryptPushPayload(
  subscription: { p256dh: string; auth: string },
  plaintext: Buffer
): Buffer {
  const uaPublic = base64UrlDecode(subscription.p256dh);
  const authSecret = base64UrlDecode(subscription.auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) {
    throw new Error("مفاتيح اشتراك غير صالحة");
  }
  const ecdh = createECDH("prime256v1");
  const asPublic = ecdh.generateKeys();
  const sharedSecret = ecdh.computeSecret(uaPublic);

  const prkKey = hkdfExtract(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    uaPublic,
    asPublic,
  ]);
  const ikm = hkdfExpand(prkKey, keyInfo, 32);

  const salt = randomBytes(16);
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16);
  const nonce = hkdfExpand(prk, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12);

  // الحمولة + بايت فاصل الحشو الأخير (0x02) حسب RFC 8188.
  const padded = Buffer.concat([plaintext, Buffer.from([2])]);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ciphertext]);
}

/** توقيع VAPID JWT (ES256) لخدمة دفع بعينها — RFC 8292. */
export function vapidAuthorization(endpoint: string, keys: VapidKeys): string {
  const publicRaw = base64UrlDecode(keys.publicKey);
  if (publicRaw.length !== 65 || publicRaw[0] !== 4) throw new Error("مفتاح VAPID عام غير صالح");
  const privateKey = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: base64UrlEncode(publicRaw.subarray(1, 33)),
      y: base64UrlEncode(publicRaw.subarray(33, 65)),
      d: keys.privateKey,
    },
    format: "jwk",
  });
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = base64UrlEncode(
    Buffer.from(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: keys.subject,
      })
    )
  );
  const signingInput = `${header}.${payload}`;
  const signature = cryptoSign("sha256", Buffer.from(signingInput), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${signingInput}.${base64UrlEncode(signature)}, k=${keys.publicKey}`;
}

