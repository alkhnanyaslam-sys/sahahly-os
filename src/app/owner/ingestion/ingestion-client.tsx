"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  FileSearch,
  ListChecks,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  X,
} from "lucide-react";
import { formatDateTimeAr, formatNumber } from "@/lib/utils";

/**
 * عميل لوحة AI Question Ingestion.
 *
 * العقد مع السيرفر: GET /api/owner/ingestion بيرجع الحالة والإحصاءات
 * والملفات والسجل، وPOST بنفس المسار مع { action } لأفعال
 * scan_now / pause / resume / retry_failed.
 *
 * التطبيع تحت بيقبل أسماء حقول بديلة شائعة (snake_case/camelCase وتجميعات
 * stats/status/settings/drive) عشان اللوحة ما تقعش لو شكل الرد اتغير حاجة
 * بسيطة، لكنه ما بيخترعش بيانات: أي قيمة مش موجودة بتتعرض «—» أو
 * «غير متاح»، ولو الـ migration غايبة بتظهر رسالة محجوب صريحة.
 */

const API_PATH = "/api/owner/ingestion";

type Rec = Record<string, unknown>;

type IngestionFile = {
  id: string;
  name: string;
  status: string;
  rights: string;
  progressPercent: number | null;
  progressLabel: string | null;
  extracted: number | null;
  inserted: number | null;
  duplicates: number | null;
  needsReview: number | null;
  subject: string | null;
  updatedAt: string | null;
  error: string | null;
};

type IngestionLog = {
  id: string;
  level: string;
  message: string;
  createdAt: string | null;
  fileName: string | null;
};

type Stats = {
  discovered: number | null;
  processed: number | null;
  inProgress: number | null;
  failed: number | null;
  extracted: number | null;
  inserted: number | null;
  duplicates: number | null;
  sourceAnswers: number | null;
  aiAnswers: number | null;
  needsReview: number | null;
};

type ConfigItem = { name: string; present: boolean; required: boolean; hint: string };
type ConfigReport = {
  configured: boolean;
  mode: string;
  summary: string;
  missing: string[];
  items: ConfigItem[];
};

type Snapshot = {
  driveConnected: boolean | null;
  enabled: boolean | null;
  config: ConfigReport | null;
  driveDetail: string | null;
  paused: boolean | null;
  lastScanAt: string | null;
  nextScanAt: string | null;
  stats: Stats;
  statsDerivedFromFiles: boolean;
  files: IngestionFile[];
  logs: IngestionLog[];
};

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; snapshot: Snapshot }
  | { kind: "blocked"; message: string }
  | { kind: "error"; message: string };

type ActionName =
  | "scan_now"
  | "pause"
  | "resume"
  | "retry_failed"
  | "enable"
  | "disable"
  | "test_connection"
  | "test_file_dry"
  | "test_file_apply";
type ViewFilter = "all" | "extracted" | "review";

/* ---------- تطبيع رد الـ API ---------- */

function asRec(value: unknown): Rec {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Rec)
    : {};
}

function pick(sources: Rec[], keys: string[]): unknown {
  for (const source of sources) {
    for (const key of keys) {
      if (source[key] !== undefined && source[key] !== null) return source[key];
    }
  }
  return undefined;
}

function pickNum(sources: Rec[], keys: string[]): number | null {
  const value = pick(sources, keys);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function pickStr(sources: Rec[], keys: string[]): string | null {
  const value = pick(sources, keys);
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function pickBool(sources: Rec[], keys: string[]): boolean | null {
  const value = pick(sources, keys);
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const v = value.toLowerCase();
    if (["true", "yes", "connected", "enabled", "active", "running", "ok"].includes(v)) return true;
    if (["false", "no", "disconnected", "disabled", "paused", "stopped", "error"].includes(v)) return false;
  }
  return null;
}

function normalizeFile(raw: unknown, index: number): IngestionFile {
  const f = asRec(raw);
  const sources = [f];
  const status = (pickStr(sources, ["status", "state", "processing_status"]) ?? "unknown").toLowerCase();
  const pagesDone = pickNum(sources, ["pages_processed", "processed_pages", "pages_done", "current_page"]);
  const pagesTotal = pickNum(sources, ["pages_total", "total_pages", "page_count"]);
  let progress = pickNum(sources, ["progress_percent", "progress", "percent_complete", "completion_percent"]);
  if (progress !== null && progress > 0 && progress <= 1) progress = progress * 100;
  if (progress === null && pagesDone !== null && pagesTotal !== null && pagesTotal > 0) {
    progress = (pagesDone / pagesTotal) * 100;
  }
  if (progress === null && ["completed", "done", "processed", "succeeded", "partially_completed"].includes(status)) progress = 100;
  if (progress === null && ["discovered", "queued", "pending", "new"].includes(status)) progress = 0;

  return {
    id: pickStr(sources, ["id", "drive_file_id", "file_id"]) ?? `file-${index}`,
    name: pickStr(sources, ["name", "file_name", "title", "original_name"]) ?? "ملف بدون اسم",
    status,
    rights: (
      pickStr(sources, ["rights_status", "rights", "license_status", "source_type", "rights_gate"]) ??
      "unknown"
    ).toLowerCase(),
    progressPercent: progress === null ? null : Math.min(100, Math.max(0, Math.round(progress))),
    progressLabel:
      pagesDone !== null && pagesTotal !== null
        ? `${formatNumber(pagesDone)} / ${formatNumber(pagesTotal)} صفحة`
        : null,
    extracted: pickNum(sources, ["questions_extracted", "extracted_questions", "extracted_count", "extracted"]),
    inserted: pickNum(sources, ["questions_inserted", "questions_published", "inserted_questions", "new_questions", "inserted_count", "inserted", "published"]),
    duplicates: pickNum(sources, ["duplicates", "duplicate_questions", "duplicates_count", "skipped_duplicates", "questions_duplicates"]),
    needsReview: pickNum(sources, ["needs_review", "questions_held", "needs_review_count", "pending_review", "review_count", "held"]),
    subject: pickStr(sources, ["subject", "subject_label", "subject_name"]),
    updatedAt: pickStr(sources, ["updated_at", "last_processed_at", "processed_at", "modified_at", "created_at"]),
    error: pickStr(sources, ["error", "error_message", "last_error", "failure_reason"]),
  };
}

function normalizeLog(raw: unknown, index: number): IngestionLog {
  const l = asRec(raw);
  return {
    id: pickStr([l], ["id"]) ?? `log-${index}`,
    level: (pickStr([l], ["level", "severity", "type", "status"]) ?? "info").toLowerCase(),
    message: pickStr([l], ["message", "msg", "detail", "error", "event"]) ?? "—",
    createdAt: pickStr([l], ["created_at", "timestamp", "at", "time"]),
    fileName: pickStr([l], ["file_name", "file", "source_file"]),
  };
}

function deriveStatsFromFiles(files: IngestionFile[]): Stats {
  const sum = (values: (number | null)[]): number | null =>
    values.some((v) => v !== null)
      ? values.reduce<number>((acc, v) => acc + (v ?? 0), 0)
      : null;
  const countStatus = (statuses: string[]) =>
    files.filter((f) => statuses.includes(f.status)).length;
  return {
    discovered: files.length,
    processed: countStatus(["completed", "done", "processed", "succeeded", "partially_completed"]),
    inProgress: countStatus(["processing", "running", "in_progress", "extracting", "solving", "validating"]),
    failed: countStatus(["failed", "error"]),
    extracted: sum(files.map((f) => f.extracted)),
    inserted: sum(files.map((f) => f.inserted)),
    duplicates: sum(files.map((f) => f.duplicates)),
    sourceAnswers: null,
    aiAnswers: null,
    needsReview: sum(files.map((f) => f.needsReview)),
  };
}

function normalizeConfig(payload: Rec): ConfigReport | null {
  const c = asRec(payload.config);
  if (!Array.isArray(c.items)) return null;
  return {
    configured: c.configured === true,
    mode: typeof c.mode === "string" ? c.mode : "none",
    summary: typeof c.summary === "string" ? c.summary : "",
    missing: Array.isArray(c.missing) ? c.missing.filter((x): x is string => typeof x === "string") : [],
    items: (c.items as unknown[]).map((raw) => {
      const r = asRec(raw);
      return {
        name: String(r.name ?? ""),
        present: r.present === true,
        required: r.required === true,
        hint: String(r.hint ?? ""),
      };
    }),
  };
}

function normalizeSnapshot(payload: Rec): Snapshot {
  const root = asRec(payload.data ?? payload);
  const status = asRec(root.status);
  const settings = asRec(root.settings);
  const drive = asRec(root.drive);
  const statsRec = asRec(root.stats ?? root.counts ?? root.summary ?? root.statistics);
  const stateSources = [root, status, settings];
  const statsSources = [statsRec, root];

  const rawFiles = (root.files ?? root.ingestion_files ?? status.files) as unknown;
  const files = Array.isArray(rawFiles) ? rawFiles.map(normalizeFile) : [];
  const rawLogs = (root.logs ?? root.ingestion_logs ?? root.errors ?? status.logs) as unknown;
  const logs = Array.isArray(rawLogs) ? rawLogs.map(normalizeLog) : [];

  const stats: Stats = {
    discovered: pickNum(statsSources, ["discovered", "files_discovered", "discovered_files", "total_files", "totalFiles"]),
    processed: pickNum(statsSources, ["processed", "files_processed", "processed_files", "completed", "completed_files"]),
    inProgress: pickNum(statsSources, ["in_progress", "processing", "running", "active", "active_jobs", "files_processing"]),
    failed: pickNum(statsSources, ["failed", "files_failed", "failed_files", "failures"]),
    extracted: pickNum(statsSources, ["questions_extracted", "questionsExtracted", "extracted_questions", "extracted", "total_questions"]),
    inserted: pickNum(statsSources, ["questions_inserted", "questions_published", "questionsPublished", "inserted_questions", "new_questions", "questions_new", "inserted"]),
    duplicates: pickNum(statsSources, ["duplicates", "duplicate_questions", "questions_duplicate", "skipped_duplicates"]),
    sourceAnswers: pickNum(statsSources, ["source_answers", "sourceAnswers", "answers_from_source", "official_answers", "printed_answers", "questions_source_answers"]),
    aiAnswers: pickNum(statsSources, ["ai_answers", "aiAnswers", "answers_from_ai", "derived_answers", "generated_answers", "questions_ai_answers"]),
    needsReview: pickNum(statsSources, ["needs_review", "questions_held", "questionsHeld", "pending_review", "review_pending", "questions_needing_review"]),
  };

  // عقد وكيل البنية: stats.filesByStatus بعدّادات لكل حالة ملف.
  const byStatus = asRec(statsRec.filesByStatus ?? root.filesByStatus);
  const statusCount = (...names: string[]): number | null => {
    let total: number | null = null;
    for (const name of names) {
      const v = byStatus[name] ?? byStatus[name.toUpperCase()];
      if (typeof v === "number") total = (total ?? 0) + v;
    }
    return total;
  };
  stats.processed ??= statusCount("completed", "partially_completed");
  stats.inProgress ??= statusCount("processing", "extracting", "solving", "validating");
  stats.failed ??= statusCount("failed");
  stats.discovered ??= statusCount(
    "discovered", "queued", "processing", "extracting", "solving",
    "validating", "completed", "partially_completed", "failed", "needs_review"
  );

  const hasStats = Object.values(stats).some((v) => v !== null);
  const derived = !hasStats && files.length > 0;

  const pausedDirect = pickBool(stateSources, ["paused", "is_paused", "monitoring_paused"]);
  const enabled = pickBool(stateSources, ["monitoring_enabled", "enabled", "is_enabled", "active"]);
  const paused = pausedDirect ?? (enabled === null ? null : !enabled);

  return {
    driveConnected: pickBool([drive, root, status], [
      "connected",
      "drive_connected",
      "driveConfigured",
      "drive_configured",
      "is_connected",
      "drive_status",
      "status",
    ]),
    driveDetail: pickStr([drive, root], ["drive_folder_name", "folder_name", "drive_account", "account_email", "folder_id", "drive_folder_id"]),
    enabled,
    config: normalizeConfig(root),
    paused,
    lastScanAt: pickStr(stateSources, ["last_scan_at", "lastScanAt", "last_run_at", "last_checked_at", "last_scan"]),
    nextScanAt: pickStr(stateSources, ["next_scan_at", "nextScanAt", "next_run_at", "next_check_at", "next_scan"]),
    stats: derived ? deriveStatsFromFiles(files) : stats,
    statsDerivedFromFiles: derived,
    files,
    logs,
  };
}

function looksLikeMissingMigration(status: number, message: string): boolean {
  if (status === 404 || status === 501) return true;
  return /ingestion_|migration|relation .* does not exist|table .* not found|schema cache|PGRST205|42P01|not (yet )?(implemented|configured|applied)/i.test(
    message
  );
}

/* ---------- تسميات العرض ---------- */

const STATUS_LABELS: Record<string, string> = {
  discovered: "مكتشف",
  new: "جديد",
  queued: "في الانتظار",
  pending: "في الانتظار",
  processing: "قيد المعالجة",
  running: "قيد المعالجة",
  in_progress: "قيد المعالجة",
  extracting: "بيستخرج",
  solving: "بيحل الأسئلة",
  validating: "بيتحقق",
  partially_completed: "اكتمل جزئيًا",
  completed: "مكتمل",
  done: "مكتمل",
  processed: "اتعالج",
  succeeded: "مكتمل",
  failed: "فشل",
  error: "فشل",
  paused: "متوقف",
  held: "محجوز",
  needs_review: "يحتاج مراجعة",
  skipped: "اتخطّى",
  duplicate: "مكرر",
  unknown: "غير معروف",
};

const RIGHTS_LABELS: Record<string, string> = {
  official: "رسمي",
  ministry: "وزارة / رسمي",
  internal: "داخلي",
  licensed: "مرخّص",
  commercial: "تجاري",
  commercial_unverified: "تجاري غير موثّق",
  unverified: "غير موثّق",
  needs_review: "NEEDS_REVIEW — يحتاج مراجعة حقوق",
  held: "محجوز",
  blocked: "محجوب",
  unknown: "حقوق غير موثّقة",
};

function statusBadgeClass(status: string): string {
  if (["completed", "done", "processed", "succeeded", "partially_completed"].includes(status))
    return "badge-success";
  if (["failed", "error"].includes(status))
    return "badge-danger";
  if (["needs_review", "held", "paused"].includes(status))
    return "badge-warning";
  if (["processing", "running", "in_progress", "extracting", "solving", "validating"].includes(status))
    return "badge border-blue-200 bg-brand-soft text-brand-deep dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200";
  return "badge-quiet";
}

function rightsBadgeClass(rights: string): string {
  if (["official", "ministry", "internal", "licensed"].includes(rights))
    return "badge-success";
  if (["blocked", "held"].includes(rights))
    return "badge-danger";
  return "badge-warning";
}

function isReviewFile(file: IngestionFile): boolean {
  return (
    file.status === "needs_review" ||
    file.status === "held" ||
    file.rights.includes("needs_review") ||
    file.rights === "unknown" ||
    file.rights.includes("unverified") ||
    (file.needsReview ?? 0) > 0
  );
}

/* ---------- مكوّنات صغيرة ---------- */

function CounterCard({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  return (
    <article className="card p-4">
      <p className="stat-label">{label}</p>
      <p className="stat-value mt-2">
        {value === null ? "—" : formatNumber(value)}
      </p>
      <p className="mt-1 text-xs text-ink-muted">{detail}</p>
    </article>
  );
}

function Badge({ label, className }: { label: string; className: string }) {
  return (
    <span className={className}>
      {label}
    </span>
  );
}

/* ---------- اللوحة ---------- */

export function IngestionClient() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [busyAction, setBusyAction] = useState<ActionName | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [viewFilter, setViewFilter] = useState<ViewFilter>("all");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [configReport, setConfigReport] = useState<ConfigReport | null>(null);
  const filesRef = useRef<HTMLElement | null>(null);
  const logsRef = useRef<HTMLElement | null>(null);

  const load = useCallback(async (silent: boolean) => {
    if (!silent) setRefreshing(true);
    try {
      const response = await fetch(API_PATH, { cache: "no-store" });
      const payload = (await response.json().catch(() => ({}))) as Rec;
      const cfg = normalizeConfig(payload);
      if (cfg) setConfigReport(cfg);
      const serverMessage =
        pickStr([payload, asRec(payload.error)], ["error", "message", "detail"]) ?? "";
      const blockedFlag =
        pickBool([payload, asRec(payload.data)], ["migration_applied", "setup_complete"]) === false ||
        pickBool([payload, asRec(payload.data)], ["blocked", "setup_required"]) === true;

      if (!response.ok || blockedFlag || payload.ok === false) {
        const message =
          serverMessage ||
          (blockedFlag
            ? "إعدادات الاستيراد لسه ما اكتملتش على السيرفر."
            : `السيرفر رجّع خطأ ${response.status}.`);
        if (blockedFlag || looksLikeMissingMigration(response.status, message)) {
          setState({
            kind: "blocked",
            message:
              "محجوب بغياب migration جداول الاستيراد (ingestion_settings / ingestion_files / ingestion_jobs / ingestion_logs / ingestion_question_links) أو غياب الـ API نفسه. اللوحة مش هتعرض أرقام وهمية — طبّق الـ migration يدويًا بعد موافقة المالك زي ما هو موثّق في docs/ingestion.md وبعدين حدّث الصفحة." +
              (serverMessage ? ` رسالة السيرفر: ${serverMessage}` : ""),
          });
        } else {
          setState({ kind: "error", message });
        }
        return;
      }
      setState({ kind: "ready", snapshot: normalizeSnapshot(payload) });
    } catch {
      setState({
        kind: "error",
        message: "مقدرناش نوصل لـ /api/owner/ingestion. اتأكد إن السيرفر شغال وجرّب تحديث الصفحة.",
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
    // تحديث صامت كل 30 ثانية عشان تقدّم المعالجة يبان من غير تحديث يدوي.
    const timer = setInterval(() => void load(true), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  async function runAction(action: ActionName) {
    setBusyAction(action);
    setActionMessage(null);
    setActionError(null);
    try {
      const response = await fetch(API_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "test_file_dry"
            ? { action: "test_file", dryRun: true }
            : action === "test_file_apply"
              ? { action: "test_file", dryRun: false }
              : { action }
        ),
      });
      const payload = (await response.json().catch(() => ({}))) as Rec;
      const cfg = normalizeConfig(payload);
      if (cfg) setConfigReport(cfg);
      const serverMessage = pickStr([payload, asRec(payload.error)], ["message", "error", "detail"]);
      if (!response.ok || payload.ok === false) {
        if (looksLikeMissingMigration(response.status, serverMessage ?? "")) {
          setActionError(
            "الفعل محجوب: migration جداول الاستيراد أو الـ API لسه مش متاحين. راجع docs/ingestion.md."
          );
        } else {
          setActionError(serverMessage ?? `الفعل فشل (خطأ ${response.status}).`);
        }
        return;
      }
      const labels: Record<ActionName, string> = {
        scan_now: "بدأ فحص Drive دلوقتي.",
        pause: "اتوقفت المراقبة والمعالجة.",
        resume: "استؤنفت المراقبة والمعالجة.",
        retry_failed: "اتعادت جدولة الملفات الفاشلة.",
        enable: "اتفعّل نظام الاستيراد.",
        disable: "اتقفل نظام الاستيراد.",
        test_connection: "اختبار الاتصال خلص.",
        test_file_dry: "اختبار الملف (dry-run) خلص من غير كتابة.",
        test_file_apply: "اختبار الملف دخل staging.",
      };
      const test = asRec(payload.test);
      const testMessage =
        typeof test.message === "string"
          ? `${test.message}${Array.isArray(test.sampleFiles) && test.sampleFiles.length ? ` أول ملفات: ${(test.sampleFiles as string[]).join("، ")}` : ""}`
          : typeof test.fileName === "string"
            ? `الملف «${test.fileName}» (${test.rightsStatus}): ${test.state} — ${test.dryRun ? "كان هيدخل" : "دخل"} ${test.wouldStore} سؤال staging، مكرر ${test.duplicates}، مراجعة ${test.needsReview}، عدّ staging قبل ${test.stagingBefore ?? "؟"} بعد ${test.stagingAfter ?? "؟"}.`
            : null;
      const cfg2 = normalizeConfig(payload);
      if (cfg2) setConfigReport(cfg2);
      setActionMessage(testMessage ?? serverMessage ?? labels[action]);
      await load(true);
    } catch {
      setActionError("مقدرناش نوصل للسيرفر لتنفيذ الفعل. جرّب تاني.");
    } finally {
      setBusyAction(null);
    }
  }

  const snapshot = state.kind === "ready" ? state.snapshot : null;

  const visibleFiles = useMemo(() => {
    if (!snapshot) return [];
    if (viewFilter === "extracted") return snapshot.files.filter((f) => (f.extracted ?? 0) > 0);
    if (viewFilter === "review") return snapshot.files.filter(isReviewFile);
    return snapshot.files;
  }, [snapshot, viewFilter]);

  const visibleLogs = useMemo(() => {
    if (!snapshot) return [];
    return errorsOnly
      ? snapshot.logs.filter((l) => ["error", "warn", "warning", "failure", "failed"].includes(l.level))
      : snapshot.logs;
  }, [snapshot, errorsOnly]);

  const errorLogCount = snapshot
    ? snapshot.logs.filter((l) => ["error", "failure", "failed"].includes(l.level)).length
    : 0;

  function scrollTo(ref: React.RefObject<HTMLElement | null>) {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const actionsDisabled = busyAction !== null || state.kind === "loading" || state.kind === "blocked";
  const actionButtonClass = "btn-secondary";
  const primaryButtonClass = "btn-primary";

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="inline-flex items-center gap-2 text-sm font-bold text-brand dark:text-blue-400">
            <ScanSearch size={16} aria-hidden="true" />
            بوابة المالك — مراقبة Google Drive
          </p>
          <h1 className="title mt-2" dir="ltr" lang="en">
            AI Question Ingestion
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-muted">
            استيراد الأسئلة بالذكاء الاصطناعي: فحص مجلد Drive يوميًا (04:00 UTC على خطة Hobby)، استخراج الأسئلة
            وإجاباتها، كشف المكرر، وحجز أي مصدر تجاري غير موثّق الحقوق في NEEDS_REVIEW
            بدل خدمته للطلاب.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(false)}
          disabled={refreshing}
          className={actionButtonClass}
        >
          <RefreshCw size={16} aria-hidden="true" className={refreshing ? "animate-spin" : undefined} />
          تحديث
        </button>
      </section>

      {state.kind === "loading" ? (
        <div role="status" aria-busy="true" className="card space-y-3 p-5">
          <div className="skeleton h-5 w-56" />
          <div className="skeleton h-11 w-full" />
          <div className="skeleton h-11 w-2/3" />
          <span className="sr-only">بيتحمّل حالة الاستيراد من السيرفر…</span>
        </div>
      ) : null}

      {state.kind === "blocked" ? (
        <div
          role="alert"
          className="alert-warning flex-col px-5 py-4 leading-7"
        >
          <p className="flex items-center gap-2 font-extrabold">
            <ShieldAlert size={18} aria-hidden="true" />
            الاستيراد محجوب — الـ migration لسه ما اتطبقتش
          </p>
          <p className="mt-1">{state.message}</p>
          <button type="button" onClick={() => void load(false)} className={`${actionButtonClass} mt-3`}>
            <RefreshCw size={16} aria-hidden="true" />
            إعادة المحاولة بعد التطبيق
          </button>
        </div>
      ) : null}

      {state.kind === "error" ? (
        <div
          role="alert"
          className="alert-error flex-col px-5 py-4 leading-7"
        >
          <p className="flex items-center gap-2 font-extrabold">
            <AlertTriangle size={18} aria-hidden="true" />
            تعذّر تحميل حالة الاستيراد
          </p>
          <p className="mt-1">{state.message}</p>
          <button type="button" onClick={() => void load(false)} className={`${actionButtonClass} mt-3`}>
            <RefreshCw size={16} aria-hidden="true" />
            إعادة المحاولة
          </button>
        </div>
      ) : null}


      {/* تقرير إعدادات Drive: الناقص بالاسم، من غير أي قيم سرية */}
      {configReport ? (
        <section aria-label="إعدادات Google Drive" className="card p-5">
          <p className="flex items-center gap-2 font-extrabold">
            {configReport.configured ? (
              <CheckCircle2 size={18} aria-hidden="true" className="text-success-700" />
            ) : (
              <CloudOff size={18} aria-hidden="true" className="text-danger-700" />
            )}
            إعداد Google Drive — {configReport.configured ? "مهيأ" : "غير مهيأ"}
          </p>
          <p className="mt-1 text-sm leading-6 text-ink-muted">{configReport.summary}</p>
          <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
            {configReport.items.map((item) => (
              <li key={item.name} className="flex items-start gap-2">
                <span aria-hidden="true" className={item.present ? "mt-0.5 shrink-0 text-brand-teal" : "mt-0.5 shrink-0 text-danger-600"}>{item.present ? <Check size={15} /> : <X size={15} />}</span>
                <span>
                  <code dir="ltr" className="font-bold">{item.name}</code>
                  <span className="text-ink-muted">
                    {" "}— {item.present ? "مضبوط" : item.required ? "ناقص (مطلوب)" : "مش مضبوط (اختياري/بديل)"}. {item.hint}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-5 text-ink-muted">
            الخطوات الدقيقة بالمصري في <code dir="ltr">docs/google-drive-setup-ar.md</code> — الأسرار
            بتتحط في Vercel Environment Variables بس، وممنوع لصقها في الشات. بعد ضبطها: Redeploy،
            ثم «اختبار الاتصال»، ثم Scan Now، ثم اختبار ملف رسمي صغير dry-run، وبعده إدخال staging،
            وآخر حاجة التفعيل.
          </p>
        </section>
      ) : null}

      {/* أزرار التحكم */}
      <section aria-label="أفعال الاستيراد" className="card p-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={actionsDisabled}
            onClick={() => void runAction("scan_now")}
            className={primaryButtonClass}
          >
            {busyAction === "scan_now" ? (
              <Loader2 size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <ScanSearch size={16} aria-hidden="true" />
            )}
            Scan Now · افحص دلوقتي
          </button>
          <button
            type="button"
            disabled={actionsDisabled || snapshot?.paused === true}
            onClick={() => void runAction("pause")}
            className={actionButtonClass}
          >
            {busyAction === "pause" ? (
              <Loader2 size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <PauseCircle size={16} aria-hidden="true" />
            )}
            Pause · إيقاف مؤقت
          </button>
          <button
            type="button"
            disabled={actionsDisabled || snapshot?.paused === false}
            onClick={() => void runAction("resume")}
            className={actionButtonClass}
          >
            {busyAction === "resume" ? (
              <Loader2 size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <PlayCircle size={16} aria-hidden="true" />
            )}
            Resume · استئناف
          </button>
          <button
            type="button"
            disabled={actionsDisabled}
            onClick={() => void runAction("retry_failed")}
            className={actionButtonClass}
          >
            {busyAction === "retry_failed" ? (
              <Loader2 size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <RotateCcw size={16} aria-hidden="true" />
            )}
            Retry Failed · إعادة الفاشلة
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction("test_connection")}
            className={actionButtonClass}
          >
            {busyAction === "test_connection" ? (
              <Loader2 size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <Cloud size={16} aria-hidden="true" />
            )}
            اختبار الاتصال (آمن)
          </button>
          <button
            type="button"
            disabled={actionsDisabled}
            onClick={() => void runAction("test_file_dry")}
            className={actionButtonClass}
          >
            {busyAction === "test_file_dry" ? (
              <Loader2 size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <FileSearch size={16} aria-hidden="true" />
            )}
            اختبار ملف رسمي صغير · dry-run
          </button>
          <button
            type="button"
            disabled={actionsDisabled}
            onClick={() => {
              if (window.confirm("هيدخل أسئلة الملف التجريبي الرسمي في staging بس (مش بنك الأسئلة)، مع منع التكرار بالبصمة. أكمل؟")) {
                void runAction("test_file_apply");
              }
            }}
            className={actionButtonClass}
          >
            {busyAction === "test_file_apply" ? (
              <Loader2 size={16} aria-hidden="true" className="animate-spin" />
            ) : (
              <CheckCircle2 size={16} aria-hidden="true" />
            )}
            إدخال الملف التجريبي staging
          </button>
          <button
            type="button"
            disabled={actionsDisabled || snapshot?.enabled === true}
            onClick={() => {
              if (window.confirm("تفعيل الاستيراد التلقائي؟ اعمل ده بس بعد نجاح اختبار الاتصال واختبار ملف رسمي صغير.")) {
                void runAction("enable");
              }
            }}
            className={actionButtonClass}
          >
            <PlayCircle size={16} aria-hidden="true" />
            تفعيل النظام
          </button>
          <button
            type="button"
            disabled={actionsDisabled || snapshot?.enabled === false}
            onClick={() => void runAction("disable")}
            className={actionButtonClass}
          >
            <PauseCircle size={16} aria-hidden="true" />
            قفل النظام
          </button>
          <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
          <button
            type="button"
            onClick={() => {
              setErrorsOnly(false);
              scrollTo(logsRef);
            }}
            className={actionButtonClass}
          >
            <ListChecks size={16} aria-hidden="true" />
            View Logs · السجل
          </button>
          <button
            type="button"
            onClick={() => {
              setViewFilter("extracted");
              scrollTo(filesRef);
            }}
            className={actionButtonClass}
          >
            <FileSearch size={16} aria-hidden="true" />
            View Extracted · المستخرج
          </button>
          <button
            type="button"
            onClick={() => {
              setViewFilter("review");
              scrollTo(filesRef);
            }}
            className={actionButtonClass}
          >
            <Eye size={16} aria-hidden="true" />
            Review Pending · بانتظار المراجعة
          </button>
        </div>
        {actionMessage ? (
          <p role="status" className="alert-success mt-3">
            <CheckCircle2 size={16} aria-hidden="true" />
            {actionMessage}
          </p>
        ) : null}
        {actionError ? (
          <p role="alert" className="alert-error mt-3">
            <AlertTriangle size={16} aria-hidden="true" />
            {actionError}
          </p>
        ) : null}
      </section>

      {snapshot ? (
        <>
          {/* حالة الاتصال والمراقبة */}
          <section aria-label="حالة الاتصال والمراقبة" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <article className="card p-5">
              <p className="flex items-center gap-2 text-sm font-bold text-ink-muted">
                {snapshot.driveConnected ? (
                  <Cloud size={17} aria-hidden="true" className="text-success-700" />
                ) : (
                  <CloudOff size={17} aria-hidden="true" className="text-danger-700" />
                )}
                اتصال Google Drive
              </p>
              <p className="mt-3 text-xl font-extrabold tabular-nums text-ink">
                {snapshot.driveConnected === null
                  ? "غير متاح من الـ API"
                  : snapshot.driveConnected
                    ? "مهيأ للاتصال"
                    : "غير مهيأ"}
              </p>
              <p className="mt-1 break-all text-xs text-ink-muted">
                {snapshot.driveDetail ?? "حسب إعدادات السيرفر بصلاحية قراءة فقط — نجاح الفحص الفعلي بيبان في آخر فحص والسجل"}
              </p>
            </article>
            <article className="card p-5">
              <p className="text-sm font-bold text-ink-muted">المراقبة والمعالجة</p>
              <p className="mt-3 text-xl font-extrabold tabular-nums text-ink">
                {snapshot.paused === null ? "غير متاح من الـ API" : snapshot.paused ? "متوقفة مؤقتًا" : "شغالة"}
              </p>
              <p className="mt-1 text-xs text-ink-muted">فحص تلقائي يومي 04:00 UTC عبر Vercel Cron (Hobby)</p>
            </article>
            <article className="card p-5">
              <p className="text-sm font-bold text-ink-muted">آخر فحص</p>
              <p className="mt-3 text-xl font-extrabold tabular-nums text-ink">
                {snapshot.lastScanAt ? formatDateTimeAr(snapshot.lastScanAt) : "لسه مفيش فحص مسجل"}
              </p>
              <p className="mt-1 text-xs text-ink-muted">بتوقيت القاهرة</p>
            </article>
            <article className="card p-5">
              <p className="text-sm font-bold text-ink-muted">الفحص القادم</p>
              <p className="mt-3 text-xl font-extrabold tabular-nums text-ink">
                {snapshot.paused
                  ? "متوقف لحد الاستئناف"
                  : snapshot.nextScanAt
                    ? formatDateTimeAr(snapshot.nextScanAt)
                    : "مع تشغيل الـcron اليومي القادم"}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {snapshot.nextScanAt ? "بتوقيت القاهرة" : "حسب جدولة الـcron اليومية — الـ API ما رجّعش وقتًا محددًا"}
              </p>
            </article>
          </section>

          {/* العدّادات */}
          <section aria-label="عدّادات الاستيراد">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              <CounterCard label="ملفات مكتشفة" value={snapshot.stats.discovered} detail="في مجلد Drive المراقب" />
              <CounterCard label="ملفات معالجة" value={snapshot.stats.processed} detail="خلصت استخراجها" />
              <CounterCard label="قيد المعالجة" value={snapshot.stats.inProgress} detail="شغالة دلوقتي" />
              <CounterCard label="ملفات فاشلة" value={snapshot.stats.failed} detail="تتعاد بـ Retry Failed" />
              <CounterCard label="أسئلة مستخرجة" value={snapshot.stats.extracted} detail="قبل كشف التكرار" />
              <CounterCard label="أسئلة جديدة" value={snapshot.stats.inserted} detail="دخلت staging (مش البنك مباشرة)" />
              <CounterCard label="أسئلة مكررة" value={snapshot.stats.duplicates} detail="اتكشفت وما دخلتش تاني" />
              <CounterCard label="إجابات من المصدر" value={snapshot.stats.sourceAnswers} detail="مطبوعة في المصدر نفسه" />
              <CounterCard label="إجابات AI" value={snapshot.stats.aiAnswers} detail="مولّدة وموسومة كإجابة AI" />
              <CounterCard label="تحتاج مراجعة" value={snapshot.stats.needsReview} detail="حقوق أو إجابات غير محسومة" />
            </div>
            {snapshot.statsDerivedFromFiles ? (
              <p className="mt-3 text-xs font-semibold text-ink-muted">
                ملحوظة: الـ API ما رجّعش إحصاءات مجمّعة، فالعدّادات دي محسوبة من قائمة الملفات
                المعروضة تحت، وإجابات المصدر/AI غير متاحة في الرد الحالي.
              </p>
            ) : null}
          </section>

          {/* جدول الملفات */}
          <section
            ref={filesRef}
            aria-label="ملفات الاستيراد"
            className="card scroll-mt-6 overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <h2 className="text-lg font-extrabold text-ink">
                {viewFilter === "extracted"
                  ? "ملفات فيها أسئلة مستخرجة"
                  : viewFilter === "review"
                    ? "ملفات بانتظار المراجعة"
                    : "الملفات"}
              </h2>
              <div className="tabs" role="group" aria-label="تصفية الملفات">
                {(
                  [
                    ["all", "الكل"],
                    ["extracted", "المستخرج"],
                    ["review", "يحتاج مراجعة"],
                  ] as [ViewFilter, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={viewFilter === value}
                    onClick={() => setViewFilter(value)}
                    className={viewFilter === value ? "tab border-brand font-bold text-brand-deep dark:text-blue-300" : "tab"}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {viewFilter === "review" ? (
              <p className="alert-warning rounded-none border-x-0 px-5 leading-6">
                دي الملفات المحجوزة أو اللي فيها أسئلة بانتظار المراجعة
                {snapshot.stats.needsReview !== null
                  ? ` — إجمالي الأسئلة بانتظار المراجعة: ${formatNumber(snapshot.stats.needsReview)}.`
                  : "."}{" "}
                قائمة مراجعة لكل سؤال على حدة مش موجودة في عقد الـ API الحالي، فالمراجعة
                التفصيلية لسه محتاجة شاشة/مسار مخصص.
              </p>
            ) : null}
            {visibleFiles.length === 0 ? (
              <div className="empty-state m-4">
                <p className="max-w-md text-sm font-semibold leading-7">
                  {snapshot.files.length === 0
                    ? "لسه مفيش ملفات مكتشفة. شغّل Scan Now أو استنى الفحص الساعي بعد توصيل Drive."
                    : "مفيش ملفات مطابقة للتصفية دي دلوقتي."}
                </p>
              </div>
            ) : (
              <div className="table-wrap rounded-none border-0">
                <table className="table-clean tabular-nums">
                  <caption className="sr-only">ملفات Drive وحالة معالجتها وحقوقها وتقدّمها</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="px-5 py-3 text-start font-bold">الملف</th>
                      <th scope="col" className="px-3 py-3 text-start font-bold">الحالة</th>
                      <th scope="col" className="px-3 py-3 text-start font-bold">التقدّم</th>
                      <th scope="col" className="px-3 py-3 text-start font-bold">الأسئلة</th>
                      <th scope="col" className="px-3 py-3 text-start font-bold">الحقوق</th>
                      <th scope="col" className="px-5 py-3 text-start font-bold">آخر تحديث</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleFiles.map((file) => (
                      <tr key={file.id} className="align-top">
                        <td className="max-w-[280px] px-5 py-3.5">
                          <p className="break-words font-bold text-ink">{file.name}</p>
                          {file.subject ? (
                            <p className="mt-0.5 text-xs text-ink-muted">{file.subject}</p>
                          ) : null}
                          {file.error ? (
                            <p className="mt-1 break-words text-xs font-semibold leading-5 text-danger-700">
                              {file.error}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-3.5">
                          <Badge label={STATUS_LABELS[file.status] ?? file.status} className={statusBadgeClass(file.status)} />
                        </td>
                        <td className="min-w-[150px] px-3 py-3.5">
                          {file.progressPercent === null ? (
                            <span className="text-ink-muted">—</span>
                          ) : (
                            <>
                              <div
                                role="progressbar"
                                aria-valuenow={file.progressPercent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`تقدّم ${file.name}`}
                                className="progress-track h-2"
                              >
                                <div
                                  className="progress-fill"
                                  style={{ width: `${file.progressPercent}%` }}
                                />
                              </div>
                              <p className="mt-1 text-xs font-semibold text-ink-muted">
                                {formatNumber(file.progressPercent)}%
                                {file.progressLabel ? ` — ${file.progressLabel}` : ""}
                              </p>
                            </>
                          )}
                        </td>
                        <td className="px-3 py-3.5 text-ink-soft">
                          {file.extracted === null && file.inserted === null && file.duplicates === null ? (
                            "—"
                          ) : (
                            <span className="leading-6">
                              مستخرجة {file.extracted === null ? "—" : formatNumber(file.extracted)}
                              <br />
                              جديدة {file.inserted === null ? "—" : formatNumber(file.inserted)} · مكررة{" "}
                              {file.duplicates === null ? "—" : formatNumber(file.duplicates)}
                              {(file.needsReview ?? 0) > 0 ? (
                                <>
                                  <br />
                                  مراجعة {formatNumber(file.needsReview ?? 0)}
                                </>
                              ) : null}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <Badge
                            label={RIGHTS_LABELS[file.rights] ?? file.rights}
                            className={rightsBadgeClass(file.rights)}
                          />
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-ink-soft">
                          {file.updatedAt ? formatDateTimeAr(file.updatedAt) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* السجل والأخطاء */}
          <section
            ref={logsRef}
            aria-label="سجل الاستيراد والأخطاء"
            className="card scroll-mt-6 overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <h2 className="text-lg font-extrabold text-ink">
                السجل والأخطاء
                {errorLogCount > 0 ? (
                  <span className="ms-2 text-sm font-bold text-danger-700">
                    ({formatNumber(errorLogCount)} خطأ)
                  </span>
                ) : null}
              </h2>
              <div className="tabs" role="group" aria-label="تصفية السجل">
                <button
                  type="button"
                  aria-pressed={!errorsOnly}
                  onClick={() => setErrorsOnly(false)}
                  className={!errorsOnly ? "tab border-brand font-bold text-brand-deep dark:text-blue-300" : "tab"}
                >
                  الكل
                </button>
                <button
                  type="button"
                  aria-pressed={errorsOnly}
                  onClick={() => setErrorsOnly(true)}
                  className={errorsOnly ? "tab border-brand font-bold text-brand-deep dark:text-blue-300" : "tab"}
                >
                  الأخطاء والتحذيرات بس
                </button>
              </div>
            </div>
            {visibleLogs.length === 0 ? (
              <div className="empty-state m-4">
                <p className="max-w-md text-sm font-semibold leading-7">
                  {snapshot.logs.length === 0
                    ? "لسه مفيش أحداث مسجلة في سجل الاستيراد."
                    : "مفيش أخطاء أو تحذيرات في السجل المعروض."}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {visibleLogs.map((log) => (
                  <li key={log.id} className="flex flex-wrap items-start gap-3 px-5 py-3.5 text-sm">
                    <Badge
                      label={
                        ["error", "failure", "failed"].includes(log.level)
                          ? "خطأ"
                          : ["warn", "warning"].includes(log.level)
                            ? "تحذير"
                            : "حدث"
                      }
                      className={
                        ["error", "failure", "failed"].includes(log.level)
                          ? "badge-danger"
                          : ["warn", "warning"].includes(log.level)
                            ? "badge-warning"
                            : "badge-quiet"
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <p className="break-words leading-6 text-ink">{log.message}</p>
                      {log.fileName ? (
                        <p className="mt-0.5 break-words text-xs text-ink-muted">{log.fileName}</p>
                      ) : null}
                    </div>
                    <span className="whitespace-nowrap text-xs font-semibold text-ink-muted">
                      {log.createdAt ? formatDateTimeAr(log.createdAt) : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
