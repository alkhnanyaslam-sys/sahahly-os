/**
 * عميل Google Drive REST (v3) لنظام الـingestion — قراءة فقط.
 *
 * الإعداد (واحد من طريقين، من غير أي أسرار في الكود):
 * 1) GOOGLE_DRIVE_ACCESS_TOKEN — توكن جاهز (بيخلص عادة بعد ساعة؛
 *    مناسب للتجربة اليدوية بس).
 * 2) Refresh-token flow (الموصى به للـcron): GOOGLE_OAUTH_CLIENT_ID +
 *    GOOGLE_OAUTH_CLIENT_SECRET + GOOGLE_OAUTH_REFRESH_TOKEN، وبيتجدد
 *    الـaccess token تلقائيًا عند الحاجة. الـscope الكافي:
 *    https://www.googleapis.com/auth/drive.readonly
 *
 * اختياري:
 * - GOOGLE_DRIVE_FOLDER_ID: حصر المسح في مجلد (بيتتبع المجلدات الفرعية
 *   في المسح الكامل؛ في المسح التزايدي بنقبل التغيير لو الملف معروف
 *   أصلًا أو أبوه المباشر هو المجلد).
 * - GOOGLE_DRIVE_SHARED_DRIVE_ID: لو المصدر Shared Drive.
 *
 * غياب الإعداد = DriveConfigError برسالة واضحة، مش فشل صامت.
 */
import type { DriveFileMeta } from "./types";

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

export function driveConfigured(): boolean {
  if (process.env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim()) return true;
  return Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim()
  );
}

export function driveFolderId(): string | null {
  return process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || null;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

/** يرجّع access token صالح، أو يرمي DriveConfigError لو الإعداد ناقص. */
export async function getDriveAccessToken(): Promise<string> {
  const direct = process.env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim();
  if (direct) return direct;

  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new DriveConfigError(
      "Google Drive مش مضبوط: عيّن GOOGLE_DRIVE_ACCESS_TOKEN أو " +
        "(GOOGLE_OAUTH_CLIENT_ID + GOOGLE_OAUTH_CLIENT_SECRET + GOOGLE_OAUTH_REFRESH_TOKEN)."
    );
  }

  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }

  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) {
    throw new DriveApiError(
      `تجديد توكن Google فشل (${response.status}): راجع الـrefresh token وصلاحياته.`,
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

async function driveFetch(path: string, params: Record<string, string> = {}): Promise<Response> {
  const token = await getDriveAccessToken();
  const url = new URL(`${DRIVE_API}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("supportsAllDrives", "true");
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new DriveApiError(
      `Google Drive API ${path} فشل (${response.status})${body ? `: ${body.slice(0, 300)}` : ""}`,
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
