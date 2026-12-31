// بوابة تشغيل فيديو نظملي على Cloudflare Workers + R2.
// النشر لما المالك يقرر يشترك: wrangler deploy مع ربط R2 bucket
// ومتغير VIDEO_PLAYBACK_SECRET نفس قيمة Vercel. من غيره القسم في
// حالة غير مفعّلة آمنة والتشغيل مقفول خادميًا.
//
// التوكن موقّع HMAC من خادم نظملي ومربوط طالب+محاضرة+جلسة+جهاز
// وينتهي في 10 دقائق ويتجدد بالنبضة. الـWorker بيتحقق من التوقيع
// والانتهاء قبل ما يسلّم أي بايت من R2، ويدعم Range للتشغيل
// المتدفق. مفيش رابط عام دائم ومفيش bucket عام.

async function verifyToken(token, secret) {
  // أي توكن مشوه (base64/JSON فاسد، أجزاء ناقصة/زائدة، سر غائب)
  // يرجع null فيرد 403، عمره ما يرمي استثناء يوقع الـWorker بـ500.
  try {
    if (!secret) return null;
    const parts = String(token || "").split(".");
    if (parts.length !== 2) return null;
    const [body, signature] = parts;
    if (!body || !signature) return null;
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sigBytes = Uint8Array.from(
      atob(signature.replace(/-/g, "+").replace(/_/g, "/")),
      (c) => c.charCodeAt(0)
    );
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      new TextEncoder().encode(body)
    );
    if (!valid) return null;
    const claims = JSON.parse(
      atob(body.replace(/-/g, "+").replace(/_/g, "/"))
    );
    if (!claims || typeof claims !== "object") return null;
    if (!claims.exp || claims.exp < Math.floor(Date.now() / 1000)) return null;
    if (!claims.key || !claims.sessionId || !claims.deviceHash) return null;
    return claims;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/play") return new Response("Not found", { status: 404 });
    const claims = await verifyToken(url.searchParams.get("t"), env.VIDEO_PLAYBACK_SECRET);
    if (!claims) return new Response("رابط التشغيل منتهي أو غير صالح.", { status: 403 });

    const range = request.headers.get("range");
    const object = await env.VIDEO_BUCKET.get(claims.key, {
      range: range ? parseRange(range) : undefined,
    });
    if (!object) return new Response("المحاضرة مش موجودة.", { status: 404 });

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("accept-ranges", "bytes");
    headers.set("cache-control", "private, no-store");
    headers.set("content-disposition", "inline");
    headers.set("x-content-type-options", "nosniff");
    if (object.range) {
      const { offset, length } = object.range;
      headers.set(
        "content-range",
        `bytes ${offset}-${offset + length - 1}/${object.size}`
      );
      headers.set("content-length", String(length));
      return new Response(object.body, { status: 206, headers });
    }
    headers.set("content-length", String(object.size));
    return new Response(object.body, { headers });
  },
};

function parseRange(header) {
  const match = /bytes=(\d+)-(\d*)/.exec(header || "");
  if (!match) return undefined;
  const offset = Number(match[1]);
  const end = match[2] ? Number(match[2]) : undefined;
  return end != null ? { offset, length: end - offset + 1 } : { offset };
}
