"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * مدير رفع الفيديو العالمي داخل لوحة المدرس.
 *
 * الرفع لا يعيش داخل صفحة الفيديو: المزود مركّب في DashboardLayout،
 * فيستمر أثناء التنقل بين الأقسام. الملف وحالة المحاضرة محفوظان في
 * IndexedDB، والرفع نفسه متعدد الأجزاء إلى R2؛ بعد تحديث الصفحة أو
 * إغلاق المتصفح وإعادة فتحه على نفس الجهاز نكمل الأجزاء الناقصة فقط
 * على نفس المحاضرة. إن لم يستطع المتصفح حفظ الملف، نطلب اختيار نفس
 * الملف ونربطه بنفس المحاضرة بدل إنشاء محاضرة مكررة.
 */

export interface VideoUploadProbe {
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number;
  height: number;
  originalSizeBytes?: number;
  compressedInBrowser?: boolean;
}

export type VideoUploadState =
  | "queued"
  | "creating"
  | "uploading"
  | "paused"
  | "offline"
  | "failed"
  | "needs_file"
  | "controlled_elsewhere"
  | "completing"
  | "ready";

export interface VideoUploadJob {
  id: string;
  clientUploadId: string | null;
  lectureId: string | null;
  title: string;
  courseId: string | null;
  groupId: string | null;
  fileName: string;
  fileType: string;
  fileSize: number;
  uploadedBytes: number;
  totalParts: number;
  completedParts: number;
  state: VideoUploadState;
  error: string | null;
  warning: string | null;
  speedBytesPerSecond: number | null;
  createdAt: number;
  updatedAt: number;
}

interface StoredJob extends VideoUploadJob {
  probe: VideoUploadProbe | null;
  file?: Blob;
  lastModified?: number;
}

interface StartUploadInput {
  title: string;
  courseId: string;
  groupId: string;
  file: File;
  probe: VideoUploadProbe;
}

interface ResumeLectureInput {
  id: string;
  client_upload_id?: string | null;
  course_id?: string | null;
  group_id?: string | null;
  title: string;
  status: string;
  compressed_size_bytes?: number | null;
  mime_type?: string | null;
  upload_total_parts?: number | null;
  upload_completed_parts?: unknown;
  upload_uploaded_bytes?: number | null;
  upload_error?: string | null;
}

interface UploadContextValue {
  jobs: VideoUploadJob[];
  startUpload: (input: StartUploadInput) => Promise<VideoUploadJob>;
  resumeLecture: (lecture: ResumeLectureInput, file?: File | null) => Promise<void>;
  attachFile: (jobId: string, file: File) => Promise<void>;
  pause: (jobId: string) => void;
  retry: (jobId: string) => void;
  dismiss: (jobId: string) => void;
}

const UploadContext = createContext<UploadContextValue | null>(null);
const DB_NAME = "nazemly-video-uploads";
const STORE_NAME = "jobs";
const PART_CONCURRENCY = 3;

class UploadPausedError extends Error {}
class UploadOfflineError extends Error {}
class RefreshSessionError extends Error {}

function publicJob(job: StoredJob): VideoUploadJob {
  const { probe: _probe, file: _file, lastModified: _lastModified, ...rest } = job;
  return rest;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB unavailable"));
  });
}

async function idbGetAll(): Promise<StoredJob[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result ?? []) as StoredJob[]);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

async function idbPut(job: StoredJob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(job);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function idbDelete(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function apiPost(payload: Record<string, unknown>) {
  const response = await fetch("/api/video/teacher", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function stateLabel(job: VideoUploadJob): string {
  switch (job.state) {
    case "queued": return "في انتظار بدء الرفع";
    case "creating": return "بنجهز المحاضرة والرفع";
    case "uploading": return "بيترفع دلوقتي — تقدر تتنقل لأي قسم";
    case "paused": return "الرفع متوقف مؤقتًا والأجزاء اللي وصلت محفوظة";
    case "offline": return "الاتصال اتقطع — هنكمل تلقائيًا لما الإنترنت يرجع";
    case "failed": return "الرفع وقف قبل ما يكمل — المحاضرة محفوظة ومش هتتكرر";
    case "needs_file": return "المحاضرة محفوظة — اختار نفس ملف الفيديو عشان نكمل الرفع";
    case "controlled_elsewhere": return "الرفع شغال من تبويب تاني لنظملي";
    case "completing": return "كل الأجزاء وصلت — بنجمع الفيديو ونتحقق منه";
    case "ready": return "الفيديو اترفع وبقى جاهز للنشر";
  }
}

export function useVideoUploads(): UploadContextValue {
  const value = useContext(UploadContext);
  if (!value) throw new Error("VideoUploadProvider missing");
  return value;
}

export default function VideoUploadProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<VideoUploadJob[]>([]);
  const [hiddenJobIds, setHiddenJobIds] = useState<Set<string>>(new Set());
  const storedRef = useRef(new Map<string, StoredJob>());
  const runningRef = useRef(new Set<string>());
  const pausedRef = useRef(new Set<string>());
  const offlinePausedRef = useRef(new Set<string>());
  const xhrRef = useRef(new Map<string, Set<XMLHttpRequest>>());
  const progressRef = useRef(new Map<string, { at: number; bytes: number; speed: number }>());
  const restoredRef = useRef(false);

  const syncJobs = useCallback(() => {
    setJobs(
      [...storedRef.current.values()]
        .map(publicJob)
        .sort((a, b) => {
          const rank = (job: VideoUploadJob) =>
            ["uploading", "creating", "queued", "completing", "offline"].includes(job.state) ? 0 :
            ["failed", "needs_file", "paused", "controlled_elsewhere"].includes(job.state) ? 1 : 2;
          return rank(a) - rank(b) || b.createdAt - a.createdAt;
        })
    );
  }, []);

  const persist = useCallback(async (job: StoredJob, warnOnFailure = false) => {
    storedRef.current.set(job.id, job);
    syncJobs();
    try {
      await idbPut(job);
      if (job.warning?.includes("مساحة حفظ المتصفح")) {
        job.warning = null;
        storedRef.current.set(job.id, job);
        syncJobs();
      }
    } catch {
      if (warnOnFailure && job.state !== "ready") {
        job.warning =
          "المتصفح ما قدرش يحفظ نسخة من الملف للاستئناف بعد التحديث. الرفع هيكمل طول ما المنصة مفتوحة، ولو حدثت الصفحة هنطلب نفس الملف ونكمل على نفس المحاضرة.";
        storedRef.current.set(job.id, job);
        syncJobs();
      }
    }
  }, [syncJobs]);

  const patchJob = useCallback(
    async (id: string, patch: Partial<StoredJob>, persistNow = true) => {
      const current = storedRef.current.get(id);
      if (!current) return null;
      const next = { ...current, ...patch, updatedAt: Date.now() };
      storedRef.current.set(id, next);
      syncJobs();
      if (persistNow) await persist(next);
      return next;
    },
    [persist, syncJobs]
  );

  const abortJobRequests = useCallback((id: string) => {
    for (const xhr of xhrRef.current.get(id) ?? []) {
      try { xhr.abort(); } catch { /* already finished */ }
    }
    xhrRef.current.delete(id);
  }, []);

  const uploadPart = useCallback(
    (
      job: StoredJob,
      part: { partNumber: number; start: number; end: number; sizeBytes: number; uploadUrl: string },
      onLoaded: (loaded: number) => void
    ): Promise<string> => {
      const file = job.file;
      if (!file) return Promise.reject(new Error("ملف الفيديو مش موجود في المتصفح."));
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const active = xhrRef.current.get(job.id) ?? new Set<XMLHttpRequest>();
        active.add(xhr);
        xhrRef.current.set(job.id, active);
        const cleanup = () => active.delete(xhr);
        xhr.open("PUT", part.uploadUrl, true);
        xhr.setRequestHeader("content-type", job.fileType || "video/mp4");
        xhr.timeout = 0;
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) onLoaded(Math.min(part.sizeBytes, event.loaded));
        };
        xhr.onload = () => {
          cleanup();
          if (xhr.status >= 200 && xhr.status < 300) {
            onLoaded(part.sizeBytes);
            resolve(xhr.getResponseHeader("etag") || `"part-${part.partNumber}"`);
          } else if ([401, 403, 404, 410].includes(xhr.status)) {
            reject(new RefreshSessionError("رابط جزء الرفع انتهى أو اتغير."));
          } else {
            reject(new Error(`جزء من الفيديو ما وصلش للتخزين (HTTP ${xhr.status}).`));
          }
        };
        xhr.onerror = () => {
          cleanup();
          reject(new Error("الاتصال اتقطع أثناء رفع جزء من الفيديو."));
        };
        xhr.onabort = () => {
          cleanup();
          if (!navigator.onLine) reject(new UploadOfflineError("offline"));
          else reject(new UploadPausedError("paused"));
        };
        xhr.send(file.slice(part.start, part.end, job.fileType || "video/mp4"));
      });
    },
    []
  );

  const executeJob = useCallback(
    async (id: string) => {
      let job = storedRef.current.get(id);
      if (!job) return;
      if (!job.file) {
        await patchJob(id, { state: "needs_file", error: null });
        return;
      }
      pausedRef.current.delete(id);
      offlinePausedRef.current.delete(id);
      await patchJob(id, {
        state: job.lectureId ? "uploading" : "creating",
        error: null,
      });

      try {
        for (let sessionAttempt = 0; sessionAttempt < 4; sessionAttempt += 1) {
          job = storedRef.current.get(id);
          if (!job?.file) throw new Error("ملف الفيديو مش موجود في المتصفح.");
          if (pausedRef.current.has(id)) throw new UploadPausedError("paused");
          if (!navigator.onLine) throw new UploadOfflineError("offline");

          const response = job.lectureId
            ? await apiPost({ action: "upload_session", lectureId: job.lectureId, sizeBytes: job.fileSize })
            : await apiPost({
                action: "create_lecture",
                clientUploadId: job.clientUploadId,
                courseId: job.courseId,
                groupId: job.groupId,
                title: job.title,
                probe: job.probe,
              });
          if (!response.ok) {
            if (response.body?.lecture?.id) {
              await patchJob(id, { lectureId: response.body.lecture.id });
            }
            throw new Error(response.body?.error || "مقدرناش نبدأ أو نستأنف الرفع.");
          }
          const lecture = response.body.lecture;
          const upload = response.body.upload;
          if (!lecture?.id || !upload) throw new Error("رد الخادم عن جلسة الرفع ناقص.");
          job = (await patchJob(id, {
            lectureId: lecture.id,
            courseId: lecture.course_id ?? job.courseId,
            groupId: lecture.group_id ?? job.groupId,
            title: lecture.title ?? job.title,
            uploadedBytes: Number(upload.uploadedBytes ?? 0),
            totalParts: Number(upload.totalParts ?? 0),
            completedParts: Array.isArray(upload.completedParts) ? upload.completedParts.length : 0,
            state: upload.complete ? "completing" : "uploading",
            error: null,
          })) ?? job;

          if (!upload.complete) {
            const parts = Array.isArray(upload.parts) ? upload.parts : [];
            let completedBytes = Number(upload.uploadedBytes ?? 0);
            let completedCount = Array.isArray(upload.completedParts) ? upload.completedParts.length : 0;
            const activeLoaded = new Map<number, number>();
            let cursor = 0;
            let lastPersistAt = 0;
            let reportChain: Promise<unknown> = Promise.resolve();

            const reportProgress = (force = false) => {
              const activeBytes = [...activeLoaded.values()].reduce((sum, value) => sum + value, 0);
              const uploadedBytes = Math.min(job!.fileSize, completedBytes + activeBytes);
              const now = performance.now();
              const previous = progressRef.current.get(id);
              let speed = previous?.speed ?? null;
              if (previous && now - previous.at >= 500 && uploadedBytes >= previous.bytes) {
                const instant = ((uploadedBytes - previous.bytes) * 1000) / (now - previous.at);
                speed = speed ? speed * 0.65 + instant * 0.35 : instant;
                progressRef.current.set(id, { at: now, bytes: uploadedBytes, speed });
              } else if (!previous) {
                progressRef.current.set(id, { at: now, bytes: uploadedBytes, speed: 0 });
              }
              const current = storedRef.current.get(id);
              if (!current) return;
              const next = {
                ...current,
                uploadedBytes,
                completedParts: completedCount,
                speedBytesPerSecond: speed && speed > 0 ? speed : current.speedBytesPerSecond,
                updatedAt: Date.now(),
              };
              storedRef.current.set(id, next);
              syncJobs();
              if (force || Date.now() - lastPersistAt > 5000) {
                lastPersistAt = Date.now();
                void persist(next);
              }
            };

            const worker = async () => {
              while (cursor < parts.length) {
                const part = parts[cursor++];
                let lastError: unknown = null;
                for (let attempt = 0; attempt < 5; attempt += 1) {
                  if (pausedRef.current.has(id)) throw new UploadPausedError("paused");
                  if (!navigator.onLine) throw new UploadOfflineError("offline");
                  try {
                    const etag = await uploadPart(job!, part, (loaded) => {
                      activeLoaded.set(part.partNumber, loaded);
                      reportProgress();
                    });
                    activeLoaded.delete(part.partNumber);
                    completedBytes += part.sizeBytes;
                    completedCount += 1;
                    reportProgress(true);
                    const lectureId = job!.lectureId;
                    reportChain = reportChain.then(() =>
                      apiPost({
                        action: "upload_part_complete",
                        lectureId,
                        partNumber: part.partNumber,
                        etag,
                      }).catch(() => undefined)
                    );
                    lastError = null;
                    break;
                  } catch (error) {
                    activeLoaded.delete(part.partNumber);
                    reportProgress();
                    if (
                      error instanceof UploadPausedError ||
                      error instanceof UploadOfflineError ||
                      error instanceof RefreshSessionError
                    ) throw error;
                    lastError = error;
                    if (attempt < 4) {
                      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
                    }
                  }
                }
                if (lastError) throw lastError;
              }
            };

            try {
              await Promise.all(
                Array.from({ length: Math.min(PART_CONCURRENCY, Math.max(1, parts.length)) }, () => worker())
              );
            } catch (error) {
              abortJobRequests(id);
              if (error instanceof RefreshSessionError && sessionAttempt < 3) continue;
              throw error;
            }
            await reportChain;
          }

          await patchJob(id, { state: "completing", uploadedBytes: job.fileSize, error: null });
          const complete = await apiPost({ action: "complete_upload", lectureId: job.lectureId });
          if (complete.ok) {
            const ready = await patchJob(id, {
              state: "ready",
              uploadedBytes: job.fileSize,
              completedParts: job.totalParts || Number(complete.body?.upload?.totalParts ?? 0),
              totalParts: job.totalParts || Number(complete.body?.upload?.totalParts ?? 0),
              error: null,
              warning: null,
              speedBytesPerSecond: null,
              file: undefined,
            });
            if (ready) {
              storedRef.current.set(id, ready);
              syncJobs();
              await idbDelete(id).catch(() => undefined);
            }
            return;
          }
          if (complete.status === 409 && sessionAttempt < 3) continue;
          throw new Error(complete.body?.error || "الأجزاء وصلت بس تجميع الفيديو ما كملش.");
        }
        throw new Error("جلسة الرفع اتغيرت كذا مرة. دوس استئناف وهنكمل على نفس المحاضرة.");
      } catch (error) {
        const current = storedRef.current.get(id);
        if (!current) return;
        if (error instanceof UploadOfflineError || !navigator.onLine) {
          offlinePausedRef.current.add(id);
          await patchJob(id, {
            state: "offline",
            error: "الاتصال اتقطع. الأجزاء اللي وصلت محفوظة وهنكمل تلقائيًا لما الإنترنت يرجع.",
            speedBytesPerSecond: null,
          });
          return;
        }
        if (error instanceof UploadPausedError || pausedRef.current.has(id)) {
          await patchJob(id, { state: "paused", error: null, speedBytesPerSecond: null });
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : "الرفع وقف قبل ما يكمل. المحاضرة والأجزاء اللي وصلت محفوظة.";
        await patchJob(id, { state: "failed", error: message, speedBytesPerSecond: null });
        if (current.lectureId) {
          void apiPost({ action: "upload_failed", lectureId: current.lectureId, error: message }).catch(
            () => undefined
          );
        }
      }
    },
    [abortJobRequests, patchJob, persist, syncJobs, uploadPart]
  );

  const runJob = useCallback(
    async (id: string) => {
      if (runningRef.current.has(id)) return;
      runningRef.current.add(id);
      try {
        const locks = (navigator as Navigator & {
          locks?: {
            request: (
              name: string,
              options: { ifAvailable: boolean },
              callback: (lock: unknown | null) => Promise<void>
            ) => Promise<void>;
          };
        }).locks;
        if (locks?.request) {
          await locks.request(`nazemly-video-upload-${id}`, { ifAvailable: true }, async (lock) => {
            if (!lock) {
              await patchJob(id, { state: "controlled_elsewhere", error: null });
              return;
            }
            await executeJob(id);
          });
        } else {
          await executeJob(id);
        }
      } finally {
        runningRef.current.delete(id);
      }
    },
    [executeJob, patchJob]
  );

  const startUpload = useCallback(
    async (input: StartUploadInput) => {
      const clientUploadId = crypto.randomUUID();
      const now = Date.now();
      const job: StoredJob = {
        id: clientUploadId,
        clientUploadId,
        lectureId: null,
        title: input.title,
        courseId: input.courseId,
        groupId: input.groupId,
        fileName: input.file.name,
        fileType: input.file.type || input.probe.mimeType || "video/mp4",
        fileSize: input.file.size,
        uploadedBytes: 0,
        totalParts: Math.max(1, Math.ceil(input.file.size / (8 * 1024 * 1024))),
        completedParts: 0,
        state: "queued",
        error: null,
        warning: null,
        speedBytesPerSecond: null,
        createdAt: now,
        updatedAt: now,
        probe: input.probe,
        file: input.file,
        lastModified: input.file.lastModified,
      };
      storedRef.current.set(job.id, job);
      syncJobs();
      void navigator.storage?.persist?.().catch(() => false);
      await persist(job, true);
      void runJob(job.id);
      return publicJob(job);
    },
    [persist, runJob, syncJobs]
  );

  const resumeLecture = useCallback(
    async (lecture: ResumeLectureInput, file?: File | null) => {
      const id = lecture.client_upload_id || `server-${lecture.id}`;
      const existing = storedRef.current.get(id) ??
        [...storedRef.current.values()].find((job) => job.lectureId === lecture.id);
      const completedParts = Array.isArray(lecture.upload_completed_parts)
        ? lecture.upload_completed_parts.length
        : existing?.completedParts ?? 0;
      const job: StoredJob = {
        id: existing?.id ?? id,
        clientUploadId: lecture.client_upload_id ?? existing?.clientUploadId ?? null,
        lectureId: lecture.id,
        title: lecture.title,
        courseId: lecture.course_id ?? existing?.courseId ?? null,
        groupId: lecture.group_id ?? existing?.groupId ?? null,
        fileName: file?.name ?? existing?.fileName ?? "ملف المحاضرة",
        fileType: file?.type || lecture.mime_type || existing?.fileType || "video/mp4",
        fileSize: Number(lecture.compressed_size_bytes ?? file?.size ?? existing?.fileSize ?? 0),
        uploadedBytes: Number(lecture.upload_uploaded_bytes ?? existing?.uploadedBytes ?? 0),
        totalParts: Number(lecture.upload_total_parts ?? existing?.totalParts ?? 0),
        completedParts,
        state: file || existing?.file ? "queued" : "needs_file",
        error: lecture.upload_error ?? null,
        warning: existing?.warning ?? null,
        speedBytesPerSecond: null,
        createdAt: existing?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
        probe: existing?.probe ?? null,
        file: file ?? existing?.file,
        lastModified: file?.lastModified ?? existing?.lastModified,
      };
      if (file && job.fileSize && file.size !== job.fileSize) {
        job.state = "needs_file";
        job.error = "الملف اللي اخترته حجمه مختلف عن ملف المحاضرة الأصلي. اختار نفس الفيديو عشان نكمل من غير تكرار.";
        job.file = existing?.file;
      }
      storedRef.current.set(job.id, job);
      syncJobs();
      await persist(job, true);
      if (job.file && job.state !== "needs_file") void runJob(job.id);
    },
    [persist, runJob, syncJobs]
  );

  const attachFile = useCallback(
    async (jobId: string, file: File) => {
      const job = storedRef.current.get(jobId);
      if (!job) return;
      if (job.fileSize && file.size !== job.fileSize) {
        await patchJob(jobId, {
          state: "needs_file",
          error: "الملف اللي اخترته حجمه مختلف عن ملف المحاضرة الأصلي. اختار نفس الفيديو عشان نكمل من غير تكرار.",
        });
        return;
      }
      await patchJob(jobId, {
        file,
        fileName: file.name,
        fileType: file.type || job.fileType,
        fileSize: file.size,
        lastModified: file.lastModified,
        state: "queued",
        error: null,
      }, false);
      const updated = storedRef.current.get(jobId);
      if (updated) await persist(updated, true);
      void runJob(jobId);
    },
    [patchJob, persist, runJob]
  );

  const pause = useCallback((jobId: string) => {
    pausedRef.current.add(jobId);
    abortJobRequests(jobId);
    void patchJob(jobId, { state: "paused", error: null, speedBytesPerSecond: null });
  }, [abortJobRequests, patchJob]);

  const retry = useCallback((jobId: string) => {
    pausedRef.current.delete(jobId);
    offlinePausedRef.current.delete(jobId);
    void runJob(jobId);
  }, [runJob]);

  const dismiss = useCallback((jobId: string) => {
    const job = storedRef.current.get(jobId);
    if (!job) return;
    if (job.state !== "ready") {
      // إخفاء مؤقت بس: المحاضرة وحالة الرفع يفضلوا محفوظين في قسم
      // الفيديو ولما ترجع/تحدث هتلاقي الاستئناف.
      setHiddenJobIds((current) => new Set(current).add(jobId));
      return;
    }
    storedRef.current.delete(jobId);
    syncJobs();
    void idbDelete(jobId).catch(() => undefined);
  }, [syncJobs]);

  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    void (async () => {
      let localJobs: StoredJob[] = [];
      try {
        localJobs = await idbGetAll();
      } catch {
        localJobs = [];
      }
      for (const raw of localJobs) {
        if (raw.state === "ready") continue;
        const file = raw.file
          ? new File([raw.file], raw.fileName, {
              type: raw.fileType || "video/mp4",
              lastModified: raw.lastModified ?? Date.now(),
            })
          : undefined;
        const interrupted = ["queued", "creating", "uploading", "completing", "offline", "controlled_elsewhere"].includes(raw.state);
        const job: StoredJob = {
          ...raw,
          file,
          state: !file ? "needs_file" : interrupted ? "queued" : raw.state,
          error: !file
            ? "المحاضرة محفوظة، بس المتصفح ما احتفظش بالملف. اختار نفس الفيديو وهنكمل على نفس المحاضرة."
            : interrupted
              ? "رجعنا نكمل الرفع من الأجزاء اللي وصلت قبل التحديث أو الإغلاق."
              : raw.error,
          speedBytesPerSecond: null,
        };
        storedRef.current.set(job.id, job);
      }
      syncJobs();

      // محاضرات غير مكتملة من جهاز/متصفح آخر تظهر أيضًا، لكنها تحتاج
      // اختيار نفس الملف لأن المتصفح الحالي لا يملك نسخته.
      try {
        const response = await fetch("/api/video/teacher?uploads=1", { cache: "no-store" });
        const body = await response.json().catch(() => ({}));
        if (response.ok && Array.isArray(body.uploads)) {
          for (const lecture of body.uploads as ResumeLectureInput[]) {
            const existing = [...storedRef.current.values()].find(
              (job) => job.lectureId === lecture.id || (lecture.client_upload_id && job.clientUploadId === lecture.client_upload_id)
            );
            if (existing) {
              existing.lectureId = lecture.id;
              existing.title = lecture.title;
              existing.courseId = lecture.course_id ?? existing.courseId;
              existing.groupId = lecture.group_id ?? existing.groupId;
              existing.fileSize = Number(lecture.compressed_size_bytes ?? existing.fileSize);
              existing.totalParts = Number(lecture.upload_total_parts ?? existing.totalParts);
              if (!runningRef.current.has(existing.id)) {
                existing.uploadedBytes = Math.max(
                  existing.uploadedBytes,
                  Number(lecture.upload_uploaded_bytes ?? 0)
                );
                existing.completedParts = Math.max(
                  existing.completedParts,
                  Array.isArray(lecture.upload_completed_parts) ? lecture.upload_completed_parts.length : 0
                );
              }
              storedRef.current.set(existing.id, existing);
            } else {
              const id = lecture.client_upload_id || `server-${lecture.id}`;
              storedRef.current.set(id, {
                id,
                clientUploadId: lecture.client_upload_id ?? null,
                lectureId: lecture.id,
                title: lecture.title,
                courseId: lecture.course_id ?? null,
                groupId: lecture.group_id ?? null,
                fileName: "ملف المحاضرة",
                fileType: lecture.mime_type || "video/mp4",
                fileSize: Number(lecture.compressed_size_bytes ?? 0),
                uploadedBytes: Number(lecture.upload_uploaded_bytes ?? 0),
                totalParts: Number(lecture.upload_total_parts ?? 0),
                completedParts: Array.isArray(lecture.upload_completed_parts) ? lecture.upload_completed_parts.length : 0,
                state: "needs_file",
                error: lecture.upload_error ?? "المحاضرة دي رفعها ما كملش. اختار نفس ملف الفيديو وهنكمل من الأجزاء اللي وصلت.",
                warning: null,
                speedBytesPerSecond: null,
                createdAt: Date.now(),
                updatedAt: Date.now(),
                probe: null,
              });
            }
          }
          syncJobs();
        }
      } catch {
        // الرفوعات المحلية تفضل ظاهرة حتى لو قراءة الخادم فشلت مؤقتًا.
      }

      for (const job of storedRef.current.values()) {
        if (job.file && job.state === "queued") void runJob(job.id);
      }
    })();
  }, [runJob, syncJobs]);

  useEffect(() => {
    const onOnline = () => {
      for (const id of [...offlinePausedRef.current]) {
        offlinePausedRef.current.delete(id);
        void runJob(id);
      }
      for (const job of storedRef.current.values()) {
        if (job.state === "offline" && job.file) void runJob(job.id);
      }
    };
    const onOffline = () => {
      for (const job of storedRef.current.values()) {
        if (["queued", "creating", "uploading", "completing"].includes(job.state)) {
          offlinePausedRef.current.add(job.id);
          abortJobRequests(job.id);
          void patchJob(job.id, {
            state: "offline",
            error: "الاتصال اتقطع. الأجزاء اللي وصلت محفوظة وهنكمل تلقائيًا لما الإنترنت يرجع.",
            speedBytesPerSecond: null,
          });
        }
      }
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const active = [...storedRef.current.values()].some((job) =>
        ["queued", "creating", "uploading", "completing"].includes(job.state)
      );
      if (!active) return;
      event.preventDefault();
      event.returnValue = "رفع الفيديو لسه شغال. لو قفلت الصفحة هنكمل من الأجزاء اللي وصلت لما ترجع على نفس الجهاز.";
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [abortJobRequests, patchJob, runJob]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      for (const job of storedRef.current.values()) {
        if (job.state === "controlled_elsewhere" && job.file) void runJob(job.id);
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [runJob]);

  const value = useMemo<UploadContextValue>(
    () => ({ jobs, startUpload, resumeLecture, attachFile, pause, retry, dismiss }),
    [attachFile, dismiss, jobs, pause, resumeLecture, retry, startUpload]
  );

  return (
    <UploadContext.Provider value={value}>
      {children}
      {jobs.some((job) => !hiddenJobIds.has(job.id)) && (
        <section
          aria-label="رفع الفيديوهات"
          className="no-print fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-3 z-[110] w-[min(92vw,390px)] space-y-2 lg:bottom-5 lg:right-5"
        >
          {jobs.filter((job) => !hiddenJobIds.has(job.id)).slice(0, 3).map((job) => {
            const pct = job.fileSize > 0 ? Math.min(100, Math.round((job.uploadedBytes / job.fileSize) * 100)) : 0;
            const etaSeconds =
              job.speedBytesPerSecond && job.speedBytesPerSecond > 0 && job.uploadedBytes < job.fileSize
                ? Math.ceil((job.fileSize - job.uploadedBytes) / job.speedBytesPerSecond)
                : null;
            const returnHref = `/dashboard/video?${new URLSearchParams({
              ...(job.courseId ? { courseId: job.courseId } : {}),
              ...(job.lectureId ? { lectureId: job.lectureId } : {}),
            }).toString()}`;
            return (
              <article
                key={job.id}
                className="rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-2xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-extrabold">{job.title}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{stateLabel(job)}</p>
                  </div>
                  <strong className="shrink-0 text-teal-700 dark:text-teal-300">{pct}%</strong>
                </div>
                <div
                  role="progressbar"
                  aria-label={`تقدم رفع ${job.title}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                  className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${job.state === "failed" || job.state === "needs_file" ? "bg-red-500" : job.state === "ready" ? "bg-emerald-500" : "bg-teal-600"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {formatBytes(job.uploadedBytes)} من {formatBytes(job.fileSize)}
                  {job.totalParts > 0 && ` · أجزاء مكتملة ${job.completedParts}/${job.totalParts}`}
                  {job.speedBytesPerSecond ? ` · ${formatBytes(job.speedBytesPerSecond)}/ثانية` : ""}
                  {etaSeconds ? ` · باقي حوالي ${etaSeconds < 60 ? `${etaSeconds} ثانية` : `${Math.ceil(etaSeconds / 60)} دقيقة`}` : ""}
                </p>
                {job.error && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">{job.error}</p>}
                {job.warning && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{job.warning}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link href={returnHref} className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-bold text-white">
                    ارجع للمحاضرة
                  </Link>
                  {["uploading", "creating", "queued", "completing"].includes(job.state) && (
                    <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={() => pause(job.id)}>
                      إيقاف مؤقت
                    </button>
                  )}
                  {["paused", "failed", "offline"].includes(job.state) && (
                    <button type="button" className="rounded-lg border px-3 py-1.5 text-sm font-bold" onClick={() => retry(job.id)}>
                      استئناف الرفع
                    </button>
                  )}
                  {job.state === "needs_file" && (
                    <label className="cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-bold">
                      اختار نفس الملف
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void attachFile(job.id, file);
                          event.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  {["ready", "paused", "failed", "needs_file", "controlled_elsewhere"].includes(job.state) && (
                    <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={() => dismiss(job.id)}>
                      إخفاء مؤقتًا
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {jobs.filter((job) => !hiddenJobIds.has(job.id)).length > 3 && (
            <p className="rounded-xl bg-slate-900/90 p-2 text-center text-sm text-white">
              وفيه {jobs.filter((job) => !hiddenJobIds.has(job.id)).length - 3} رفع تاني شغال أو مستني الاستئناف.
            </p>
          )}
        </section>
      )}
    </UploadContext.Provider>
  );
}
