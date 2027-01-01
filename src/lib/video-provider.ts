import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * مزوّد فيديو نظملي: Cloudflare R2 (تخزين خاص) + Worker (بوابة توقيع).
 *
 * لا إنفاق ولا اشتراك من الكود: من غير مفاتيح البيئة القسم في حالة
 * «غير مفعّل آمنة» — الصفحات والصلاحيات والتحليل شغالين، والرفع
 * والتشغيل بيقولوا بوضوح إن التخزين لسه مش مربوط، من غير ما يكسر
 * أي حاجة في المنصة. أول ما المفاتيح تتحط في Vercel يشتغل الرفع
 * المباشر الموقّع والتشغيل بروابط موقعة قصيرة من غير تعديل كود.
 *
 * متغيرات البيئة (env.example):
 *   VIDEO_R2_ACCOUNT_ID / VIDEO_R2_ACCESS_KEY_ID /
 *   VIDEO_R2_SECRET_ACCESS_KEY / VIDEO_R2_BUCKET
 *   VIDEO_WORKER_BASE_URL (بوابة التشغيل) / VIDEO_PLAYBACK_SECRET
 */

export interface VideoProviderConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  workerBaseUrl: string | null;
  playbackSecret: string | null;
}

export function videoProviderConfig(): VideoProviderConfig | null {
  const accountId = process.env.VIDEO_R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.VIDEO_R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.VIDEO_R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.VIDEO_R2_BUCKET?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    workerBaseUrl: process.env.VIDEO_WORKER_BASE_URL?.trim().replace(/\/$/, "") || null,
    playbackSecret: process.env.VIDEO_PLAYBACK_SECRET?.trim() || null,
  };
}

export function videoStorageConfigured(): boolean {
  return videoProviderConfig() !== null;
}

export function videoPlaybackConfigured(): boolean {
  const config = videoProviderConfig();
  return Boolean(config?.playbackSecret);
}

/* ------------------------------------------------------------------ */
/* بوابة الضغط والفحص قبل ما أي بايت يوصل Cloud                        */
/* ------------------------------------------------------------------ */

/**
 * ملف الضغط المعتمد: 720p واضحة بصوت نقي وحجم أصغر.
 * H.264/WebM عند 1.6Mbps فيديو + 96kbps صوت ≈ 0.76GB لمحاضرة
 * 60 دقيقة بدل 2-4GB خام، والجودة على شاشة طالب كافية جدًا لشرح
 * وسبورة. البوابة بتفحص قبل الرفع وبتعرض الحجم قبل/بعد تقديريًا،
 * والمدرس يقدر يضغط في متصفحه (720p) أو يرفع ملف مضغوط جاهز
 * بيعدي نفس الفحص. مفيش ملف بيعدي البوابة من غير فحص نوع وحجم
 * ومدة وأبعاد ومعدل بتات.
 */
export const VIDEO_PROFILE = {
  maxHeight: 720,
  videoKbps: 1600,
  audioKbps: 96,
  maxDurationMinutes: 120,
  maxUploadBytes: 2 * 1024 * 1024 * 1024,
  acceptedMime: ["video/mp4", "video/webm", "video/quicktime"] as readonly string[],
} as const;

export interface VideoProbe {
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number;
  height: number;
}

export interface GateResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** الحجم التقديري بعد الضغط بملف 720p المعتمد. */
  estimatedCompressedBytes: number;
  /** معدل البتات الحالي للملف بالكيلوبت/ثانية. */
  currentKbps: number;
  targetKbps: number;
  needsCompression: boolean;
}

export function estimatedCompressedBytes(durationSeconds: number): number {
  const totalKbps = VIDEO_PROFILE.videoKbps + VIDEO_PROFILE.audioKbps;
  return Math.round((totalKbps * 1000 * Math.max(0, durationSeconds)) / 8);
}

export function evaluateVideoGate(probe: VideoProbe): GateResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const targetKbps = VIDEO_PROFILE.videoKbps + VIDEO_PROFILE.audioKbps;
  const currentKbps =
    probe.durationSeconds > 0
      ? Math.round((probe.sizeBytes * 8) / probe.durationSeconds / 1000)
      : 0;

  if (!VIDEO_PROFILE.acceptedMime.includes(probe.mimeType)) {
    errors.push("نوع الملف مش مدعوم. ارفع MP4 أو WebM أو MOV.");
  }
  if (!(probe.sizeBytes > 0) || probe.sizeBytes > VIDEO_PROFILE.maxUploadBytes) {
    errors.push("حجم الملف أكبر من الحد المسموح للرفع (2GB). اضغطه الأول.");
  }
  if (!(probe.durationSeconds > 0)) {
    errors.push("مش عارفين نقرأ مدة الفيديو. جرّب ملف تاني.");
  } else if (probe.durationSeconds > VIDEO_PROFILE.maxDurationMinutes * 60) {
    errors.push(`المحاضرة أطول من ${VIDEO_PROFILE.maxDurationMinutes} دقيقة. قسّمها محاضرتين.`);
  }
  if (!(probe.width > 0) || !(probe.height > 0)) {
    errors.push("مش عارفين نقرأ أبعاد الفيديو.");
  } else if (probe.height > 1080) {
    errors.push("الدقة أعلى من 1080p. اضغط الفيديو لـ720p قبل الرفع عشان الحجم والجودة يتوازنوا.");
  } else if (probe.height > VIDEO_PROFILE.maxHeight) {
    warnings.push("الدقة أعلى من 720p؛ الضغط لـ720p هيصغّر الحجم من غير ما يبوّظ وضوح الشرح.");
  }
  if (probe.height > 0 && probe.height < 360) {
    warnings.push("الدقة أقل من 360p؛ الصورة ممكن تبقى ضعيفة على شاشة كبيرة.");
  }

  const needsCompression =
    probe.height > VIDEO_PROFILE.maxHeight || currentKbps > targetKbps * 1.6;
  if (needsCompression && errors.length === 0) {
    warnings.push(
      "الملف أكبر من ملف الضغط المعتمد (720p). اضغطه في المتصفح أو ارفع نسخة مضغوطة عشان الرفع يبقى أسرع والتخزين أصغر."
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    estimatedCompressedBytes: estimatedCompressedBytes(probe.durationSeconds),
    currentKbps,
    targetKbps,
    needsCompression,
  };
}

/** فحص ملفات الشرح/التدريب: نوع حقيقي من أول بايتات، لا امتداد بس. */
export function sniffAssetKind(bytes: Uint8Array): "pdf" | "png" | "jpeg" | "webp" | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46)) return "pdf"; // %PDF
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "png";
  if (starts(0xff, 0xd8, 0xff)) return "jpeg";
  if (
    bytes.length >= 12 &&
    starts(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export const MAX_ASSET_BYTES = 25 * 1024 * 1024;

/* ------------------------------------------------------------------ */
/* R2: روابط موقعة SigV4 (رفع مباشر من متصفح المدرس، لا مرور بالخادم) */
/* ------------------------------------------------------------------ */

function sha256Hex(data: string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function presignR2(
  config: VideoProviderConfig,
  method: "PUT" | "GET" | "HEAD" | "DELETE" | "POST",
  key: string,
  expiresSeconds: number,
  extraQuery: Record<string, string> = {}
): string {
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const canonicalUri = `/${config.bucket}/${key.split("/").map(awsEncode).join("/")}`;
  const queryEntries: [string, string][] = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${config.accessKeyId}/${scope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expiresSeconds)],
    ["X-Amz-SignedHeaders", "host"],
    ...Object.entries(extraQuery),
  ];
  const canonicalQuery = queryEntries
    .map(([name, value]) => [awsEncode(name), awsEncode(value)] as const)
    // ترتيب SigV4 بايت-ببايت؛ localeCompare يرتب uploads/partNumber قبل
    // X-Amz-* فينتج توقيعًا مختلفًا عن حساب R2 ويرفض بدء/رفع الأجزاء.
    .sort(([aName, aValue], [bName, bValue]) =>
      aName === bName
        ? aValue < bValue
          ? -1
          : aValue > bValue
            ? 1
            : 0
        : aName < bName
          ? -1
          : 1
    )
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export function newLectureKey(teacherId: string, lectureId: string, mimeType: string): string {
  const ext = mimeType === "video/webm" ? "webm" : mimeType === "video/quicktime" ? "mov" : "mp4";
  return `lectures/${teacherId}/${lectureId}/${randomUUID()}.${ext}`;
}

export function presignedUploadUrl(key: string, expiresSeconds = 3600): string | null {
  const config = videoProviderConfig();
  if (!config) return null;
  return presignR2(config, "PUT", key, expiresSeconds);
}

export const VIDEO_UPLOAD_PART_SIZE_BYTES = 8 * 1024 * 1024;

export interface MultipartPartPlan {
  partNumber: number;
  start: number;
  end: number;
  sizeBytes: number;
}

export interface CompletedMultipartPart {
  partNumber: number;
  etag: string;
  sizeBytes: number;
}

export function planMultipartUpload(
  sizeBytes: number,
  partSizeBytes = VIDEO_UPLOAD_PART_SIZE_BYTES
): MultipartPartPlan[] {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return [];
  const safePartSize = Math.max(5 * 1024 * 1024, Math.floor(partSizeBytes));
  const parts: MultipartPartPlan[] = [];
  for (let start = 0, partNumber = 1; start < sizeBytes; start += safePartSize, partNumber += 1) {
    const end = Math.min(sizeBytes, start + safePartSize);
    parts.push({ partNumber, start, end, sizeBytes: end - start });
  }
  return parts;
}

export function presignedMultipartPartUrl(
  key: string,
  uploadId: string,
  partNumber: number,
  expiresSeconds = 3600
): string | null {
  const config = videoProviderConfig();
  if (!config) return null;
  return presignR2(config, "PUT", key, expiresSeconds, {
    partNumber: String(partNumber),
    uploadId,
  });
}

function xmlDecode(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function xmlEncode(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function xmlTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match ? xmlDecode(match[1].trim()) : null;
}

export function parseMultipartPartsXml(xml: string): CompletedMultipartPart[] {
  const parts: CompletedMultipartPart[] = [];
  for (const match of xml.matchAll(/<Part>([\s\S]*?)<\/Part>/g)) {
    const block = match[1];
    const partNumber = Number(xmlTag(block, "PartNumber"));
    const etag = xmlTag(block, "ETag");
    const sizeBytes = Number(xmlTag(block, "Size"));
    if (Number.isInteger(partNumber) && partNumber > 0 && etag && Number.isFinite(sizeBytes)) {
      parts.push({ partNumber, etag, sizeBytes });
    }
  }
  return parts.sort((a, b) => a.partNumber - b.partNumber);
}

export function buildCompleteMultipartXml(parts: CompletedMultipartPart[]): string {
  const rows = [...parts]
    .sort((a, b) => a.partNumber - b.partNumber)
    .map(
      (part) =>
        `<Part><PartNumber>${part.partNumber}</PartNumber><ETag>${xmlEncode(part.etag)}</ETag></Part>`
    )
    .join("");
  return `<CompleteMultipartUpload>${rows}</CompleteMultipartUpload>`;
}

export async function initiateMultipartUpload(
  key: string,
  mimeType: string
): Promise<{ ok: true; uploadId: string } | { ok: false; error: string }> {
  const config = videoProviderConfig();
  if (!config) return { ok: false, error: "تخزين الفيديو مش مربوط." };
  try {
    const response = await fetch(presignR2(config, "POST", key, 300, { uploads: "" }), {
      method: "POST",
      headers: { "content-type": mimeType || "video/mp4" },
      signal: AbortSignal.timeout(15000),
    });
    const xml = await response.text();
    const uploadId = xmlTag(xml, "UploadId");
    if (!response.ok || !uploadId) {
      return { ok: false, error: xmlTag(xml, "Message") || "مقدرناش نبدأ رفع الفيديو." };
    }
    return { ok: true, uploadId };
  } catch {
    return { ok: false, error: "الاتصال بالتخزين اتقطع قبل بدء الرفع." };
  }
}

export async function listMultipartParts(
  key: string,
  uploadId: string
): Promise<
  | { ok: true; parts: CompletedMultipartPart[] }
  | { ok: false; error: string; missingUpload: boolean }
> {
  const config = videoProviderConfig();
  if (!config) return { ok: false, error: "تخزين الفيديو مش مربوط.", missingUpload: false };
  const parts: CompletedMultipartPart[] = [];
  let marker = 0;
  try {
    for (let page = 0; page < 20; page += 1) {
      const query: Record<string, string> = { uploadId };
      if (marker > 0) query["part-number-marker"] = String(marker);
      const response = await fetch(presignR2(config, "GET", key, 300, query), {
        signal: AbortSignal.timeout(15000),
      });
      const xml = await response.text();
      if (!response.ok) {
        const code = xmlTag(xml, "Code") || "";
        return {
          ok: false,
          error: xmlTag(xml, "Message") || "مقدرناش نقرأ أجزاء الرفع السابقة.",
          missingUpload: code === "NoSuchUpload" || response.status === 404,
        };
      }
      const pageParts = parseMultipartPartsXml(xml);
      parts.push(...pageParts);
      if (xmlTag(xml, "IsTruncated") !== "true") break;
      marker = Number(xmlTag(xml, "NextPartNumberMarker") || pageParts.at(-1)?.partNumber || 0);
      if (!marker) break;
    }
    return { ok: true, parts: parts.sort((a, b) => a.partNumber - b.partNumber) };
  } catch {
    return { ok: false, error: "الاتصال بالتخزين اتقطع أثناء قراءة تقدم الرفع.", missingUpload: false };
  }
}

export async function completeMultipartUpload(
  key: string,
  uploadId: string,
  parts: CompletedMultipartPart[]
): Promise<{ ok: true } | { ok: false; error: string; missingUpload: boolean }> {
  const config = videoProviderConfig();
  if (!config) return { ok: false, error: "تخزين الفيديو مش مربوط.", missingUpload: false };
  try {
    const response = await fetch(presignR2(config, "POST", key, 300, { uploadId }), {
      method: "POST",
      headers: { "content-type": "application/xml" },
      body: buildCompleteMultipartXml(parts),
      signal: AbortSignal.timeout(30000),
    });
    const xml = await response.text();
    const code = xmlTag(xml, "Code");
    if (!response.ok || code) {
      return {
        ok: false,
        error: xmlTag(xml, "Message") || "مقدرناش نجمع أجزاء الفيديو في التخزين.",
        missingUpload: code === "NoSuchUpload" || response.status === 404,
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "الاتصال بالتخزين اتقطع أثناء تجميع الفيديو.", missingUpload: false };
  }
}

export async function abortMultipartUpload(key: string, uploadId: string): Promise<boolean> {
  const config = videoProviderConfig();
  if (!config) return false;
  try {
    const response = await fetch(presignR2(config, "DELETE", key, 300, { uploadId }), {
      method: "DELETE",
      signal: AbortSignal.timeout(15000),
    });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

export function presignedPlaybackObjectUrl(key: string, expiresSeconds = 300): string | null {
  const config = videoProviderConfig();
  if (!config) return null;
  return presignR2(config, "GET", key, expiresSeconds);
}

export async function verifyUploadedObject(
  key: string
): Promise<{ ok: boolean; sizeBytes: number | null }> {
  const config = videoProviderConfig();
  if (!config) return { ok: false, sizeBytes: null };
  try {
    const response = await fetch(presignR2(config, "HEAD", key, 300), {
      method: "HEAD",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return { ok: false, sizeBytes: null };
    const length = Number(response.headers.get("content-length") ?? "");
    return { ok: true, sizeBytes: Number.isFinite(length) && length > 0 ? length : null };
  } catch {
    return { ok: false, sizeBytes: null };
  }
}

export async function deleteProviderObject(key: string): Promise<boolean> {
  const config = videoProviderConfig();
  if (!config) return false;
  try {
    const response = await fetch(presignR2(config, "DELETE", key, 300), {
      method: "DELETE",
      signal: AbortSignal.timeout(10000),
    });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* تشغيل مربوط بالجلسة والجهاز: الرابط الظاهر للطالب على نطاق نظملي  */
/* نفسه، وبوابة التطبيق تتحقق من دخوله وكوكي ربط HttpOnly وجلسة     */
/* المشاهدة والمقعد قبل تمرير Range إلى R2. التوكن موقّع بمفتاح      */
/* مشتق خاص ببوابة التطبيق، فنسخه إلى رابط Worker أو جهاز/متصفح آخر  */
/* لا يكفي للتشغيل. التجديد بالنبضة يحافظ على الاستئناف والمشاهدتين. */
/* ------------------------------------------------------------------ */

export interface PlaybackClaims {
  lectureId: string;
  studentId: string;
  portalUserId: string;
  sessionId: string;
  deviceHash: string;
  key: string;
  exp: number;
}

function playbackSigningKey(secret: string): Buffer {
  return createHmac("sha256", secret).update("nazemly-app-playback-v2").digest();
}

export function signPlaybackToken(claims: Omit<PlaybackClaims, "exp">, ttlSeconds = 900): string | null {
  const config = videoProviderConfig();
  if (!config?.playbackSecret) return null;
  const payload: PlaybackClaims = {
    ...claims,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", playbackSigningKey(config.playbackSecret))
    .update(body)
    .digest("base64url");
  return `${body}.${signature}`;
}

export function verifyPlaybackToken(token: string | null): PlaybackClaims | null {
  const config = videoProviderConfig();
  if (!config?.playbackSecret || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [body, signature] = parts;
  const expected = createHmac("sha256", playbackSigningKey(config.playbackSecret))
    .update(body)
    .digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as PlaybackClaims;
    if (!claims || typeof claims !== "object") return null;
    if (!claims.lectureId || !claims.studentId || !claims.portalUserId || !claims.sessionId || !claims.deviceHash || !claims.key) return null;
    if (!Number.isFinite(claims.exp) || claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function playbackUrl(token: string): string {
  return `/api/video/play?t=${encodeURIComponent(token)}`;
}

export function playbackBindCookieName(sessionId: string): string {
  return `nz_video_bind_${sessionId.replace(/-/g, "")}`;
}

export function playbackBindValue(portalUserId: string, sessionId: string, deviceHash: string): string | null {
  const config = videoProviderConfig();
  if (!config?.playbackSecret) return null;
  return createHmac("sha256", playbackSigningKey(config.playbackSecret))
    .update(`bind:${portalUserId}:${sessionId}:${deviceHash}`)
    .digest("base64url");
}

export function playbackBindMatches(
  supplied: string | undefined,
  portalUserId: string,
  sessionId: string,
  deviceHash: string
): boolean {
  const expected = playbackBindValue(portalUserId, sessionId, deviceHash);
  if (!supplied || !expected) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hashValue(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
