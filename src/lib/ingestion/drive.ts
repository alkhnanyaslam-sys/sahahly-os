/**
 * عميل Google Drive REST (v3) لنظام الـingestion — قراءة فقط.
 *
 * الإعداد (واحد من ثلاثة، من غير أي أسرار في الكود):
 * 1) Service account (الموصى به — الأسهل والآمن): GOOGLE_SERVICE_ACCOUNT_JSON
 *    محتوى ملف مفتاح JSON كما هو أو base64 منه، ونشارك المجلد مع بريد
 *    الـservice account بصلاحية Viewer. أو الزوج
 *    GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.
 *    مفيش refresh token بينتهي ولا شاشة موافقة.
 * 2) Refresh-token flow: GOOGLE_OAUTH_CLIENT_ID + GOOGLE_OAUTH_CLIENT_SECRET
 *    + GOOGLE_OAUTH_REFRESH_TOKEN، وبيتجدد الـaccess token تلقائيًا.
 *    (تنبيه: تطبيق OAuth في وضع Testing الـrefresh token بتاعه بينتهي
 *    بعد ٧ أيام — لازم Publish للتطبيق.)
 * 3) GOOGLE_DRIVE_ACCESS_TOKEN — توكن جاهز (بيخلص عادة بعد ساعة؛
 *    مناسب للتجربة اليدوية بس).
 * الـscope الوحيد المطلوب في كل الطرق:
 * https://www.googleapis.com/auth/drive.readonly
 *
 * اختياري:
 * - GOOGLE_DRIVE_FOLDER_ID: حصر المسح في مجلد (بيتتبع المجلدات الفرعية
 *   في المسح الكامل؛ في المسح التزايدي بنقبل التغيير لو الملف معروف
 *   أصلًا أو أبوه المباشر هو المجلد).
 * - GOOGLE_DRIVE_SHARED_DRIVE_ID: لو المصدر Shared Drive.
 *
 * غياب الإعداد = DriveConfigError برسالة واضحة، مش فشل صامت.
 */
import { createSign } from "node:crypto";
import type { DriveFileMeta } from "./types";

export const DRIVE_READONLY_SCOPE = "https://www.googleapis.com/auth/drive.readonly";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const FILE_FIELDS =
  "id,name,mimeType,size,md5Checksum,version,modifiedTime,createdTime,parents,trashed,webViewLink";
export const FOLDER_MIME = "application/vnd.google-apps.folder";
const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";

export class DriveConfigError extends Error {}
export class DriveApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const env = (name: string): string => process.env[name]?.trim() ?? "";

export type DriveAuthMode = "service_account" | "oauth_refresh" | "access_token" | "none";

export interface DriveConfigItem {
  name: string;
  present: boolean;
  required: boolean;
  hint: string;
}

export interface DriveConfigReport {
  configured: boolean;
  mode: DriveAuthMode;
  folderIdSet: boolean;
  sharedDriveIdSet: boolean;
  /** أسماء المتغيرات الناقصة للطريقة الأقرب للاكتمال (فاضية لو مهيأ). */
  missing: string[];
  items: DriveConfigItem[];
  /** جملة عربية واحدة تلخص الحالة للوحة المالك. */
  summary: string;
}

interface ServiceAccountKey {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

/**
 * يقرأ مفتاح service account من البيئة من غير ما يسرّب قيمته:
 * GOOGLE_SERVICE_ACCOUNT_JSON (JSON خام أو base64) أو الزوج
 * EMAIL + PRIVATE_KEY (الـ\n الحرفية بتتحول لأسطر). null لو مش موجود،
 * وDriveConfigError لو موجود بس صيغته غلط.
 */
export function serviceAccountKey(): ServiceAccountKey | null {
  const raw = env("GOOGLE_SERVICE_ACCOUNT_JSON");
  if (raw) {
    let parsed: { client_email?: string; private_key?: string; token_uri?: string };
    try {
      const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      throw new DriveConfigError(
        "GOOGLE_SERVICE_ACCOUNT_JSON مش JSON صالح (ولا base64 لJSON): انسخ محتوى ملف المفتاح كله كما هو."
      );
    }
    if (!parsed.client_email || !parsed.private_key) {
      throw new DriveConfigError(
        "GOOGLE_SERVICE_ACCOUNT_JSON ناقص client_email أو private_key: ده مش ملف مفتاح service account كامل."
      );
    }
    return {
      clientEmail: parsed.client_email,
      privateKey: parsed.private_key.replace(/\\n/g, "\n"),
      tokenUri: parsed.token_uri || TOKEN_ENDPOINT,
    };
  }
  const email = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const key = env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
  if (email || key) {
    if (!email || !key) {
      throw new DriveConfigError(
        "إعداد service account ناقص: لازم GOOGLE_SERVICE_ACCOUNT_EMAIL وGOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY مع بعض، أو GOOGLE_SERVICE_ACCOUNT_JSON لوحده."
      );
    }
    return { clientEmail: email, privateKey: key.replace(/\\n/g, "\n"), tokenUri: TOKEN_ENDPOINT };
  }
  return null;
}

function hasServiceAccountEnv(): boolean {
  return Boolean(
    env("GOOGLE_SERVICE_ACCOUNT_JSON") ||
      (env("GOOGLE_SERVICE_ACCOUNT_EMAIL") && env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY"))
  );
}

function hasOauthEnv(): boolean {
  return Boolean(
    env("GOOGLE_OAUTH_CLIENT_ID") && env("GOOGLE_OAUTH_CLIENT_SECRET") && env("GOOGLE_OAUTH_REFRESH_TOKEN")
  );
}

export function driveAuthMode(): DriveAuthMode {
  if (hasServiceAccountEnv()) return "service_account";
  if (hasOauthEnv()) return "oauth_refresh";
  if (env("GOOGLE_DRIVE_ACCESS_TOKEN")) return "access_token";
  return "none";
}

export function driveConfigured(): boolean {
  return driveAuthMode() !== "none";
}

/**
 * تقرير إعدادات آمن للعرض في لوحة المالك: أسماء وحضور فقط،
 * عمره ما بيحتوي قيمة أي سر.
 */
export function driveConfigReport(): DriveConfigReport {
  const mode = driveAuthMode();
  const saMissing: string[] = [];
  if (!env("GOOGLE_SERVICE_ACCOUNT_JSON")) {
    if (!env("GOOGLE_SERVICE_ACCOUNT_EMAIL")) saMissing.push("GOOGLE_SERVICE_ACCOUNT_EMAIL");
    if (!env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY")) saMissing.push("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
    if (saMissing.length === 2) saMissing.splice(0, 2, "GOOGLE_SERVICE_ACCOUNT_JSON");
  }
  const oauthMissing = [
    "GOOGLE_OAUTH_CLIENT_ID",
    "GOOGLE_OAUTH_CLIENT_SECRET",
    "GOOGLE_OAUTH_REFRESH_TOKEN",
  ].filter((name) => !env(name));
  // الطريقة اللي بدأها فعلًا هي اللي نعرض ناقصها، وإلا الأقرب للاكتمال.
  const startedOauth = oauthMissing.length < 3;
  const startedSa = Boolean(
    env("GOOGLE_SERVICE_ACCOUNT_EMAIL") || env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY")
  );
  const missing =
    mode !== "none"
      ? []
      : startedOauth && !startedSa
        ? oauthMissing
        : startedSa && !startedOauth
          ? saMissing
          : saMissing.length <= oauthMissing.length
            ? saMissing
            : oauthMissing;

  const item = (name: string, required: boolean, hint: string): DriveConfigItem => ({
    name,
    present: Boolean(env(name)),
    required,
    hint,
  });
  const items: DriveConfigItem[] = [
    item("GOOGLE_SERVICE_ACCOUNT_JSON", mode === "service_account", "الطريقة الموصى بها: محتوى ملف مفتاح service account كله (أو base64 منه)."),
    item("GOOGLE_SERVICE_ACCOUNT_EMAIL", false, "بديل عن JSON: بريد الـservice account (نفس اللي بتشارك المجلد معاه Viewer)."),
    item("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", false, "بديل عن JSON: الـprivate_key من ملف المفتاح."),
    item("GOOGLE_OAUTH_CLIENT_ID", mode === "oauth_refresh", "بديل OAuth: من Google Cloud Console → Credentials."),
    item("GOOGLE_OAUTH_CLIENT_SECRET", mode === "oauth_refresh", "بديل OAuth: سر الـOAuth client."),
    item("GOOGLE_OAUTH_REFRESH_TOKEN", mode === "oauth_refresh", "بديل OAuth: refresh token بصلاحية drive.readonly."),
    item("GOOGLE_DRIVE_ACCESS_TOKEN", false, "تجربة يدوية قصيرة العمر بس — ما يعتمدش عليه."),
    item("GOOGLE_DRIVE_FOLDER_ID", true, "معرّف مجلد الأسئلة المراقب (من رابط المجلد في Drive)."),
    item("GOOGLE_DRIVE_SHARED_DRIVE_ID", false, "اختياري: بس لو المجلد داخل Shared Drive."),
    item("CRON_SECRET", true, "سر حماية مسار الـcron (مضبوط أصلًا في المشروع)."),
    item("GEMINI_API_KEY", true, "لاستخراج الأسئلة (مضبوط أصلًا في المشروع)."),
  ];

  const folderIdSet = Boolean(env("GOOGLE_DRIVE_FOLDER_ID"));
  const modeLabel =
    mode === "service_account"
      ? "service account"
      : mode === "oauth_refresh"
        ? "OAuth refresh token"
        : mode === "access_token"
          ? "access token قصير العمر (تجربة بس)"
          : "لا شيء";
  const summary =
    mode === "none"
      ? `غير مهيأ: ناقص ${missing.join(" + ")} (أو بديل OAuth كامل). راجع docs/google-drive-setup-ar.md.`
      : `مهيأ بـ${modeLabel}${folderIdSet ? " ومجلد مراقب مضبوط" : " — لكن GOOGLE_DRIVE_FOLDER_ID مش مضبوط فالمسح هيشوف كل اللي الحساب يقدر يقراه"}.`;

  return {
    configured: mode !== "none",
    mode,
    folderIdSet,
    sharedDriveIdSet: Boolean(env("GOOGLE_DRIVE_SHARED_DRIVE_ID")),
    missing,
    items,
    summary,
  };
}

export function driveFolderId(): string | null {
  return env("GOOGLE_DRIVE_FOLDER_ID") || null;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

const b64url = (input: string | Buffer): string =>
  Buffer.from(input).toString("base64url");

/** JWT موقع بمفتاح service account → access token بصلاحية قراءة فقط. */
async function serviceAccountAccessToken(key: ServiceAccountKey): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: key.clientEmail,
      scope: DRIVE_READONLY_SCOPE,
      aud: key.tokenUri,
      iat: now,
      exp: now + 3600,
    })
  );
  let signature: string;
  try {
    signature = createSign("RSA-SHA256")
      .update(`${header}.${claims}`)
      .sign(key.privateKey, "base64url");
  } catch {
    throw new DriveConfigError(
      "توقيع JWT بمفتاح الـservice account فشل: الـprivate_key صيغته غلط أو ناقص أسطر BEGIN/END PRIVATE KEY."
    );
  }
  const response = await fetch(key.tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  if (!response.ok) {
    throw new DriveApiError(
      `تبادل توكن service account فشل (${response.status}): اتأكد إن Drive API مفعّلة في المشروع وإن المفتاح مش ملغي.`,
      response.status
    );
  }
  const payload = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!payload.access_token) {
    throw new DriveApiError("تبادل توكن service account رجّع رد من غير access_token.", response.status);
  }
  cachedToken = {
    value: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
  };
  return cachedToken.value;
}

/** يرجّع access token صالح، أو يرمي DriveConfigError لو الإعداد ناقص. */
export async function getDriveAccessToken(): Promise<string> {
  const mode = driveAuthMode();
  if (mode === "access_token") return env("GOOGLE_DRIVE_ACCESS_TOKEN");
  if (mode === "none") {
    const report = driveConfigReport();
    throw new DriveConfigError(
      `Google Drive مش مضبوط: ناقص ${report.missing.join(" + ")}. الخطوات في docs/google-drive-setup-ar.md.`
    );
  }
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }
  if (mode === "service_account") {
    const key = serviceAccountKey();
    if (!key) throw new DriveConfigError("إعداد service account ناقص.");
    return serviceAccountAccessToken(key);
  }
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_OAUTH_CLIENT_ID"),
      client_secret: env("GOOGLE_OAUTH_CLIENT_SECRET"),
      refresh_token: env("GOOGLE_OAUTH_REFRESH_TOKEN"),
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) {
    throw new DriveApiError(
      `تجديد توكن Google فشل (${response.status}): راجع الـrefresh token (لو التطبيق في وضع Testing بينتهي بعد ٧ أيام) وصلاحياته.`,
      response.status
    );
  }
  const payload = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!payload.access_token) {
    throw new DriveApiError("تجديد توكن Google رجّع رد من غير access_token.", response.status);
  }
  cachedToken = {
    value: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
  };
  return cachedToken.value;
}

/** تلميح عربي مفهوم لأخطاء Drive الشائعة، بدل رسالة خام. */
export function driveErrorHint(status: number): string {
  if (status === 401) return "التوكن مرفوض/منتهي: راجع المفتاح أو الـrefresh token.";
  if (status === 403)
    return "ممنوع: غالبًا Drive API مش مفعّلة في مشروع Google Cloud، أو المجلد مش متشارك مع الحساب/الـservice account بصلاحية Viewer.";
  if (status === 404)
    return "مش موجود أو مش متشارك: راجع GOOGLE_DRIVE_FOLDER_ID وإن المجلد متشارك مع نفس الحساب.";
  if (status === 429) return "حد معدل Google: استنى شوية وجرّب تاني.";
  return "راجع السجل وإعدادات Google Cloud.";
}

async function driveFetch(path: string, params: Record<string, string> = {}): Promise<Response> {
  const token = await getDriveAccessToken();
  const url = new URL(`${DRIVE_API}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("supportsAllDrives", "true");
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new DriveApiError(
      `Google Drive API ${path} فشل (${response.status}): ${driveErrorHint(response.status)}${body ? ` [${body.slice(0, 200)}]` : ""}`,
      response.status
    );
  }
  return response;
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  md5Checksum?: string;
  version?: string;
  modifiedTime?: string;
  createdTime?: string;
  parents?: string[];
  trashed?: boolean;
  webViewLink?: string;
}

function normalise(raw: RawDriveFile): DriveFileMeta {
  return {
    id: raw.id,
    name: raw.name,
    mimeType: raw.mimeType,
    sizeBytes: raw.size ? Number(raw.size) : null,
    md5Checksum: raw.md5Checksum ?? null,
    version: raw.version ?? null,
    modifiedTime: raw.modifiedTime ?? null,
    createdTime: raw.createdTime ?? null,
    parents: raw.parents ?? [],
    trashed: Boolean(raw.trashed),
    webViewLink: raw.webViewLink ?? null,
  };
}

export interface DriveListPage {
  files: DriveFileMeta[];
  nextPageToken: string | null;
}

/** صفحة واحدة من files.list. من غير folderId بيمسح كل اللي التوكن شايفه. */
export async function listDriveFiles(options: {
  pageToken?: string | null;
  folderId?: string | null;
  pageSize?: number;
} = {}): Promise<DriveListPage> {
  const folderId = options.folderId ?? driveFolderId();
  const clauses = ["trashed = false", `mimeType != '${FOLDER_MIME}'`];
  if (folderId) clauses.push(`'${folderId.replace(/'/g, "\\'")}' in parents`);

  const params: Record<string, string> = {
    q: clauses.join(" and "),
    fields: `nextPageToken,files(${FILE_FIELDS})`,
    pageSize: String(Math.min(options.pageSize ?? 200, 1000)),
    orderBy: "modifiedTime desc",
    includeItemsFromAllDrives: "true",
  };
  const sharedDriveId = process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID?.trim();
  if (sharedDriveId) {
    params.driveId = sharedDriveId;
    params.corpora = "drive";
  }
  if (options.pageToken) params.pageToken = options.pageToken;

  const response = await driveFetch("/files", params);
  const payload = (await response.json()) as { files?: RawDriveFile[]; nextPageToken?: string };
  return {
    files: (payload.files ?? []).map(normalise),
    nextPageToken: payload.nextPageToken ?? null,
  };
}

async function listSubfolderIds(folderId: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | null = null;
  do {
    const params: Record<string, string> = {
      q: `trashed = false and mimeType = '${FOLDER_MIME}' and '${folderId.replace(/'/g, "\\'")}' in parents`,
      fields: "nextPageToken,files(id)",
      pageSize: "1000",
      includeItemsFromAllDrives: "true",
    };
    if (pageToken) params.pageToken = pageToken;
    const response = await driveFetch("/files", params);
    const payload = (await response.json()) as { files?: { id: string }[]; nextPageToken?: string };
    ids.push(...(payload.files ?? []).map((file) => file.id));
    pageToken = payload.nextPageToken ?? null;
  } while (pageToken);
  return ids;
}

/**
 * كل الملفات (مسح كامل) مع تتبّع المجلدات الفرعية لو فيه GOOGLE_DRIVE_FOLDER_ID.
 * المجلدات نفسها مش بترجع — ملفات بس.
 */
export async function listAllDriveFiles(): Promise<DriveFileMeta[]> {
  const rootFolder = driveFolderId();
  const foldersToVisit: (string | null)[] = [rootFolder];
  const visited = new Set<string>();
  const all: DriveFileMeta[] = [];

  while (foldersToVisit.length > 0) {
    const folderId = foldersToVisit.shift() ?? null;
    if (folderId) {
      if (visited.has(folderId)) continue;
      visited.add(folderId);
      foldersToVisit.push(...(await listSubfolderIds(folderId)));
    }
    let pageToken: string | null = null;
    do {
      const page = await listDriveFiles({ pageToken, folderId });
      all.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);
  }
  return all;
}

/** توكن بداية التغييرات للمسح التزايدي (يتحفظ في ingestion_settings). */
export async function getDriveStartPageToken(): Promise<string> {
  const params: Record<string, string> = {};
  const sharedDriveId = process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID?.trim();
  if (sharedDriveId) params.driveId = sharedDriveId;
  const response = await driveFetch("/changes/startPageToken", params);
  const payload = (await response.json()) as { startPageToken?: string };
  if (!payload.startPageToken) {
    throw new DriveApiError("Google Drive مرجّعش startPageToken.", response.status);
  }
  return payload.startPageToken;
}

export interface DriveChange {
  fileId: string;
  removed: boolean;
  file: DriveFileMeta | null;
}

export interface DriveChangesPage {
  changes: DriveChange[];
  nextPageToken: string | null;
  /** يتحفظ مكان التوكن القديم لما الصفحات تخلص. */
  newStartPageToken: string | null;
}

/** صفحة من changes.list ابتداءً من توكن محفوظ. */
export async function listDriveChanges(pageToken: string): Promise<DriveChangesPage> {
  const params: Record<string, string> = {
    pageToken,
    fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FILE_FIELDS}))`,
    pageSize: "200",
    includeItemsFromAllDrives: "true",
    includeRemoved: "true",
  };
  const sharedDriveId = process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID?.trim();
  if (sharedDriveId) params.driveId = sharedDriveId;

  const response = await driveFetch("/changes", params);
  const payload = (await response.json()) as {
    changes?: { fileId: string; removed?: boolean; file?: RawDriveFile }[];
    nextPageToken?: string;
    newStartPageToken?: string;
  };
  return {
    changes: (payload.changes ?? []).map((change) => ({
      fileId: change.fileId,
      removed: Boolean(change.removed),
      file: change.file ? normalise(change.file) : null,
    })),
    nextPageToken: payload.nextPageToken ?? null,
    newStartPageToken: payload.newStartPageToken ?? null,
  };
}

/** كل التغييرات من توكن محفوظ + التوكن الجديد للحفظ. */
export async function listAllDriveChanges(
  pageToken: string
): Promise<{ changes: DriveChange[]; newStartPageToken: string | null }> {
  const changes: DriveChange[] = [];
  let token: string | null = pageToken;
  let newStartPageToken: string | null = null;
  while (token) {
    const page: DriveChangesPage = await listDriveChanges(token);
    changes.push(...page.changes);
    newStartPageToken = page.newStartPageToken ?? newStartPageToken;
    token = page.nextPageToken;
  }
  return { changes, newStartPageToken };
}

export async function getDriveFileMeta(fileId: string): Promise<DriveFileMeta> {
  const response = await driveFetch(`/files/${encodeURIComponent(fileId)}`, {
    fields: FILE_FIELDS,
  });
  return normalise((await response.json()) as RawDriveFile);
}

export interface DownloadedDriveFile {
  bytes: ArrayBuffer;
  contentType: string;
}

/**
 * تنزيل محتوى ملف. Google Docs بتتصدّر PDF؛ باقي الأنواع بتنزل كما هي
 * (PDF/صور). الملفات الكبيرة جدًا مسؤولية المستدعي يفحص sizeBytes قبلها.
 */
export async function downloadDriveFile(
  fileId: string,
  mimeType?: string | null
): Promise<DownloadedDriveFile> {
  const isGoogleDoc = mimeType === GOOGLE_DOC_MIME;
  const path = isGoogleDoc
    ? `/files/${encodeURIComponent(fileId)}/export`
    : `/files/${encodeURIComponent(fileId)}`;
  const params: Record<string, string> = isGoogleDoc
    ? { mimeType: "application/pdf" }
    : { alt: "media" };
  const response = await driveFetch(path, params);
  return {
    bytes: await response.arrayBuffer(),
    contentType:
      response.headers.get("content-type") ?? (isGoogleDoc ? "application/pdf" : "application/octet-stream"),
  };
}

/** الأنواع اللي نظام الـingestion بيتعامل معها؛ غيرها بيُكتشف ويتحجز للمراجعة. */
export function isSupportedIngestionMime(mimeType: string | null | undefined): boolean {
  if (!mimeType) return false;
  return (
    mimeType === "application/pdf" ||
    mimeType.startsWith("image/") ||
    mimeType === "text/plain" ||
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mimeType === GOOGLE_DOC_MIME
  );
}

export interface DriveConnectionTest {
  ok: boolean;
  mode: DriveAuthMode;
  /** بريد الحساب اللي التوكن شغال بيه إن رجعته Google (service account أو مستخدم). */
  accountEmail: string | null;
  folder: { id: string; name: string } | null;
  /** أسماء أول ملفات باينة في المجلد (ميتاداتا بس، من غير تنزيل). */
  sampleFiles: string[];
  message: string;
}

/**
 * اختبار اتصال آمن: توكن + ميتاداتا المجلد + أسماء أول ٥ ملفات.
 * لا تنزيل محتوى ولا كتابة في Drive ولا قاعدة البيانات.
 */
export async function testDriveConnection(): Promise<DriveConnectionTest> {
  const report = driveConfigReport();
  if (!report.configured) {
    return {
      ok: false,
      mode: report.mode,
      accountEmail: null,
      folder: null,
      sampleFiles: [],
      message: report.summary,
    };
  }
  // about.get بيأكد إن التوكن صالح وإن Drive API مفعّلة.
  const aboutRes = await driveFetch("/about", { fields: "user(emailAddress,displayName)" });
  const about = (await aboutRes.json()) as {
    user?: { emailAddress?: string; displayName?: string };
  };
  const accountEmail = about.user?.emailAddress ?? null;

  const folderId = driveFolderId();
  let folder: DriveConnectionTest["folder"] = null;
  if (folderId) {
    const meta = await getDriveFileMeta(folderId);
    folder = { id: meta.id, name: meta.name };
  }
  const page = await listDriveFiles({ pageSize: 5 });
  return {
    ok: true,
    mode: report.mode,
    accountEmail,
    folder,
    sampleFiles: page.files.map((f) => f.name),
    message: folder
      ? `الاتصال شغال: المجلد «${folder.name}» باين، وأول ملفاته معروضة تحت (ميتاداتا بس).`
      : "الاتصال شغال، بس GOOGLE_DRIVE_FOLDER_ID مش مضبوط: العينة دي من كل اللي الحساب يقدر يقراه. اضبط المجلد قبل التفعيل.",
  };
}
