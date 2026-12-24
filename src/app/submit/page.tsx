"use client";

import { countPhrase, FILES } from "@/lib/arabic-count";

import Link from "next/link";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {AlertCircle, CheckCircle2, FileText, ImagePlus, Loader2, Trash2, UploadCloud} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { siteConfig } from "@/config/site";
import ThemeToggle from "@/components/ThemeToggle";
import { cn, formatDateTimeAr } from "@/lib/utils";
import BrandMark from "@/components/BrandMark";

interface AvailableAssessment {
  id: string;
  title: string;
  type: "homework" | "quiz" | "mock_exam";
  total_marks: number;
  deadline: string | null;
  /** mcq_essay معناها إن فيه سؤال مقالي بيتكتب هنا، مش على الورق. */
  answer_mode?: "mcq" | "mcq_essay";
}

interface StudentInfo {
  group_name: string | null;
}

interface StudentResult {
  assessment_title: string;
  score: number | null;
  total_marks: number;
  approved_at: string | null;
}

interface UploadTarget {
  path: string;
  token: string;
  signed_url: string;
}

type Step = "code" | "select" | "done";

const TYPE_LABELS: Record<AvailableAssessment["type"], string> = {
  homework: "واجب",
  quiz: "اختبار قصير",
  mock_exam: "امتحان تجريبي",
};

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_FILES = 20;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const RAW_BUCKET = "raw-submissions";

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} م.ب`;
}

/**
 * ضغط صور الورق في المتصفح قبل الرفع.
 *
 * صورة موبايل عادية بتيجي 3-4 ميجابايت، وده بياكل تخزين وبطء رفع من غير أي فايدة
 * للتصحيح. بنصغّرها لأقصى بعد 2400 بكسل وبجودة عالية (من 0.9 لـ0.72) لحد ما تنزل تحت
 * 700 كيلوبايت. الحدود دي متعمّدة: الضغط الزيادة بيوكل الإشارة السالبة والأقواس
 * في خط اليد، والتصحيح بيتأثر بيهم أكتر من أي مكسب في الحجم.
 */
/** أقصى عدد صفحات لملف PDF واحد — نفس الحد اللي على السيرفر (MAX_PAGES في pdf-to-images). */
const MAX_PDF_PAGES = 20;

/**
 * بنقرا عدد صفحات الـPDF في المتصفح قبل الرفع، عشان الملف الكبير يترفض فورًا
 * من غير ما يستهلك رفع ولا استنى السيرفر.
 * لو الحساب فشل لأي سبب، بنرجّع null وبنسيبه يعدّي — السيرفر لسه بيحرس الحد.
 */
async function pdfPageCount(file: File): Promise<number | null> {
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const settings = pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string } };
    settings.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const data = new Uint8Array(await file.arrayBuffer());
    const task = pdfjs.getDocument({ data });
    const doc = await task.promise;
    const pages = doc.numPages;
    // التنظيف بيتم على الـloading task، وفشله مش بيفشّل عدّ الصفحات.
    await (task as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => {});
    return pages;
  } catch {
    return null;
  }
}

const COMPRESS_ABOVE_BYTES = 900 * 1024;
const TARGET_BYTES = 700 * 1024;
const MAX_DIMENSION = 2400;

async function optimizeImageForGrading(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= COMPRESS_ABOVE_BYTES) return file;

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("مقدرناش نجهّز الصورة للرفع."));
      image.src = objectUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    let best: Blob | null = null;
    for (const quality of [0.9, 0.84, 0.78, 0.72]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality)
      );
      if (!blob) continue;
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= TARGET_BYTES) break;
    }

    if (!best || best.size >= file.size) return file;

    const optimizedName = `${file.name.replace(/\.[^.]+$/, "")}.jpg`;
    return new File([best], optimizedName, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function SubmitPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("code");
  const [studentCode, setStudentCode] = useState("");
  const [student, setStudent] = useState<StudentInfo | null>(null);
  const [pageCap, setPageCap] = useState<number>(MAX_PDF_PAGES);
  const [assessments, setAssessments] = useState<AvailableAssessment[]>([]);
  const [results, setResults] = useState<StudentResult[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [essayAnswer, setEssayAnswer] = useState<string>("");
  // الامتحان اللي فيه مقالي: الطالب بيكتب إجابته هنا على الكيبورد، مش على الورق.
  const selectedNeedsEssay =
    assessments.find((item) => item.id === selectedId)?.answer_mode === "mcq_essay";
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  async function handleCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const code = studentCode.trim();
    if (code.length < 3) {
      setError("اكتب كود الطالب زي ما هو مطبوع على بطاقتك.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/submissions/available", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_code: code }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        student?: StudentInfo;
        assessments?: AvailableAssessment[];
        results?: StudentResult[];
        page_cap?: number;
      };

      if (!response.ok || !body.student) {
        setError(body.error ?? "مقدرناش نتأكد من الكود. جرّب تاني.");
        return;
      }

      setPageCap(typeof body.page_cap === "number" ? body.page_cap : MAX_PDF_PAGES);
      setStudent(body.student);
      setAssessments(body.assessments ?? []);
      setResults(body.results ?? []);
      setSelectedId(body.assessments?.[0]?.id ?? "");
      setStudentCode(code);
      setStep("select");
    } catch {
      setError("مفيش اتصال. اتأكد من النت وجرّب تاني.");
    } finally {
      setLoading(false);
    }
  }

  async function handleFilesChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;

    const invalidType = picked.find((file) => !ACCEPTED_TYPES.includes(file.type));
    if (invalidType) {
      setError(`الملف "${invalidType.name}" مش مدعوم. الصيغ اللي بنقبلها: JPG, PNG, WEBP, PDF.`);
      return;
    }

    const tooBig = picked.find((file) => file.size > MAX_FILE_SIZE);
    if (tooBig) {
      setError(`الملف "${tooBig.name}" أكبر من 10 ميجابايت.`);
      return;
    }

    for (const pdf of picked.filter((file) => file.type === "application/pdf")) {
      const pages = await pdfPageCount(pdf);
      if (pages === null) {
        setError(
          `مقدرناش نقرا عدد صفحات الملف "${pdf.name}". جرّب تصدّره تاني من البرنامج اللي كتبته بيه، أو صوّر الورق بالموبايل وارفع الصور بدل الـPDF.`
        );
        return;
      }
      if (pages > pageCap) {
        setError(
          `الملف "${pdf.name}" فيه ${pages} صفحة، وأقصى حد ${pageCap} صفحة للورقة الواحدة على باقة مدرسك. قسّمه لملفين وارفعهما.`
        );
        return;
      }
    }

    const merged = [...files, ...picked];
    if (merged.length > MAX_FILES) {
      setError(`أقصى عدد ${countPhrase(MAX_FILES, FILES)} في التسليم الواحد.`);
      return;
    }
    setFiles(merged);
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleUpload() {
    setError(null);

    if (!selectedId) {
      setError("اختار الواجب اللي هتسلّمه.");
      return;
    }
    if (files.length === 0) {
      setError("زوّد صورة أو ملف PDF واحد على الأقل.");
      return;
    }
    if (selectedNeedsEssay && essayAnswer.trim().length < 10) {
      setError("اكتب إجابتك على السؤال المقالي الأول (10 حروف على الأقل).");
      return;
    }

    setUploading(true);
    setProgress(0);

    try {
      const preparedFiles = await Promise.all(files.map(optimizeImageForGrading));
      const urlResponse = await fetch("/api/submissions/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_code: studentCode,
          assessment_id: selectedId,
          files: preparedFiles.map((file) => ({ content_type: file.type })),
        }),
      });
      const urlBody = (await urlResponse.json().catch(() => ({}))) as {
        error?: string;
        uploads?: UploadTarget[];
      };

      if (!urlResponse.ok || !urlBody.uploads || urlBody.uploads.length !== files.length) {
        setError(urlBody.error ?? "مقدرناش نجهّز رفع الملفات. جرّب تاني.");
        setUploading(false);
        return;
      }

      const supabase = createClient();
      const uploads = urlBody.uploads;

      for (let i = 0; i < preparedFiles.length; i += 1) {
        const file = preparedFiles[i];
        const target = uploads[i];
        if (!file || !target) continue;

        const { error: uploadError } = await supabase.storage
          .from(RAW_BUCKET)
          .uploadToSignedUrl(target.path, target.token, file, {
            contentType: file.type,
          });

        if (uploadError) {
          setError(`الملف "${file.name}" ما اترفعش. جرّب تاني.`);
          setUploading(false);
          return;
        }

        setProgress(Math.round(((i + 1) / files.length) * 100));
      }

      const createResponse = await fetch("/api/submissions/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_code: studentCode,
          assessment_id: selectedId,
          file_paths: uploads.map((upload) => upload.path),
          essay_answer: selectedNeedsEssay ? essayAnswer.trim() : null,
        }),
      });
      const createBody = (await createResponse.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!createResponse.ok) {
        setError(createBody.error ?? "مقدرناش نخلّص التسليم. جرّب تاني.");
        setUploading(false);
        return;
      }

      setStep("done");
    } catch {
      setError("حصل خطأ وإحنا بنرفع. اتأكد من النت وجرّب تاني.");
    } finally {
      setUploading(false);
    }
  }

  function resetAll() {
    setStep("code");
    setStudentCode("");
    setStudent(null);
    setAssessments([]);
    setSelectedId("");
    setFiles([]);
    setError(null);
    setProgress(0);
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-10rem)] w-full max-w-xl flex-col px-4 py-8 sm:py-12">
      <div className="flex items-center justify-between gap-2">
        <Link href="/" className="flex min-h-11 items-center gap-2 text-brand-deep dark:text-blue-300">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-navy text-white">
            <BrandMark className="h-[22px] w-[22px]" />
          </span>
          <span dir="ltr" lang="en" className="font-latin text-xl font-bold">
            {siteConfig.name}
          </span>
        </Link>
        <ThemeToggle className="min-h-11 px-3" />
      </div>

      <h1 className="title mt-6 text-center">بوابة تسليم الطلاب</h1>
      <p className="mt-1 text-center text-sm text-ink-muted">
        سلّم حلك بسهولة من الموبايل، بدون تسجيل حساب.
      </p>

      <div className="card mt-6 p-5 sm:p-6">
        {step === "code" ? (
          <form onSubmit={handleCodeSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="student-code" className="label">
                كود الطالب
              </label>
              <input
                id="student-code"
                type="text"
                dir="ltr"
                inputMode="text"
                autoComplete="off"
                autoCapitalize="characters"
                className="input text-center text-lg tracking-widest"
                placeholder="ST-0001"
                value={studentCode}
                onChange={(e) => setStudentCode(e.target.value)}
                disabled={loading}
                required
              />
              <p className="field-hint">
                ستجد الكود مطبوعًا على بطاقتك أو اسأل مدرسك.
              </p>
            </div>

            {error ? <ErrorBox message={error} /> : null}

            <button type="submit" className="btn-primary w-full py-3" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  بيتأكد...
                </>
              ) : (
                "متابعة"
              )}
            </button>
          </form>
        ) : null}

        {step === "select" && student ? (
          <div className="space-y-5">
            <div className="alert-info flex-col gap-0">
              <p className="text-sm text-ink-muted">أهلًا بيك</p>
              <p className="text-lg font-bold text-blue-800 dark:text-blue-200">
                {student.group_name ?? "كودك اتقبل — كمّل الرفع"}
              </p>
              {student.group_name ? (
                <p className="text-sm text-ink-soft">مجموعتك</p>
              ) : null}
            </div>

            {results.length > 0 ? (
              <div className="border-t border-line pt-4">
                <p className="font-semibold text-ink">نتايجك المعتمدة</p>
                <ul className="mt-2 space-y-1.5">
                  {results.map((result) => (
                    <li
                      key={`${result.assessment_title}-${result.approved_at ?? ""}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span className="text-ink-soft">{result.assessment_title}</span>
                      <span className="font-bold text-ink">
                        {result.score === null
                          ? "بانتظار الاعتماد"
                          : (
                            <span dir="ltr" className="inline-block">
                              {result.score} / {result.total_marks}
                            </span>
                          )}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-ink-muted">الدرجة النهائية بعد اعتماد المدرس.</p>
              </div>
            ) : null}

            {assessments.length === 0 ? (
              <div className="empty-state">
                <p className="font-semibold text-ink-soft">مفيش واجبات للتسليم دلوقتي.</p>
                <p className="mt-1 text-sm text-ink-muted">
                  إما أنك سلّمت كل الواجبات أو انتهت مواعيدها.
                </p>
              </div>
            ) : (
              <>
                <fieldset>
                  <legend className="label">اختار الواجب</legend>
                  <div className="space-y-2">
                    {assessments.map((assessment) => {
                      const closed =
                        Boolean(assessment.deadline) &&
                        new Date(assessment.deadline as string).getTime() < Date.now();
                      return (
                      <label
                        key={assessment.id}
                        className={cn(
                          "flex min-h-11 items-start gap-3 rounded-card border p-4 transition-colors",
                          closed
                            ? "cursor-not-allowed border-line bg-surface-muted opacity-60"
                            : "cursor-pointer",
                          !closed && selectedId === assessment.id
                            ? "border-brand bg-brand-soft dark:bg-blue-950"
                            : !closed && "border-line bg-surface hover:border-line-strong hover:bg-surface-muted"
                        )}
                      >
                        <input
                          type="radio"
                          name="assessment"
                          value={assessment.id}
                          checked={selectedId === assessment.id}
                          onChange={() => setSelectedId(assessment.id)}
                          disabled={uploading || closed}
                          className="mt-1.5 h-4 w-4 accent-brand"
                        />
                        <span className="flex-1">
                          <span className="block font-semibold text-ink">{assessment.title}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                            <span className="badge border-blue-200 bg-brand-soft text-brand-deep dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200">{TYPE_LABELS[assessment.type]}</span>
                            {assessment.answer_mode === "mcq_essay" ? (
                              <span className="badge-warning">فيه سؤال مقالي</span>
                            ) : null}
                            <span>الدرجة: {assessment.total_marks}</span>
                            {assessment.deadline ? (
                              <span>آخر موعد: {formatDateTimeAr(assessment.deadline)}</span>
                            ) : null}
                            {closed ? <span className="badge-warning">انتهى التسليم</span> : null}
                          </span>
                        </span>
                      </label>
                      );
                    })}
                  </div>
                </fieldset>

                {selectedNeedsEssay ? (
                  <div className="rounded-card border border-line bg-surface-muted p-4">
                    <label htmlFor="essay-answer" className="label">
                      إجابة السؤال المقالي
                    </label>
                    <p className="mb-2 text-xs leading-6 text-ink-muted">
                      اكتب إجابتك هنا على الكيبورد. الإجابة بتوصل للمدرس يصححها بنفسه، ومفيش تصحيح آلي للمقالي.
                    </p>
                    <textarea
                      id="essay-answer"
                      value={essayAnswer}
                      onChange={(event) => setEssayAnswer(event.target.value)}
                      rows={6}
                      disabled={uploading}
                      placeholder="اكتب إجابتك بالتفصيل، زي ما هتكتبها في الورقة."
                      className="input leading-8"
                    />
                  </div>
                ) : null}

                <div>
                  <span className="label">صور الحل أو ملف PDF</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    multiple
                    className="sr-only"
                    onChange={handleFilesChange}
                    disabled={uploading}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="flex min-h-11 w-full flex-col items-center justify-center gap-2 rounded-panel border border-dashed border-line-strong bg-surface px-4 py-8 text-brand-deep dark:text-blue-300 transition-colors hover:border-blue-300 dark:border-blue-800 hover:bg-brand-soft dark:hover:bg-blue-950"
                  >
                    <ImagePlus size={28} aria-hidden="true" />
                    <span className="text-sm font-semibold">دوس تصوّر أو تختار ملفات</span>
                    <span className="text-xs text-ink-muted">
                      JPG / PNG / WEBP / PDF — حتى 10 ميجابايت للملف
                    </span>
                  </button>

                  {files.length > 0 ? (
                    <ul className="mt-3 space-y-2">
                      {files.map((file, index) => (
                        <li
                          key={`${file.name}-${index}`}
                          className="flex min-h-11 items-center gap-3 rounded-control border border-line bg-surface px-3 py-2"
                        >
                          <FileText size={18} className="shrink-0 text-brand dark:text-blue-400" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span dir="ltr" className="block truncate text-left text-sm text-ink">
                              {file.name}
                            </span>
                            <span className="text-xs text-ink-muted">{formatSize(file.size)}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => removeFile(index)}
                            disabled={uploading}
                            aria-label={`حذف ${file.name}`}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-danger-50 hover:text-danger-600"
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                {uploading ? (
                  <div aria-live="polite">
                    <div className="mb-1.5 flex items-center justify-between text-sm">
                      <span className="font-semibold text-ink-soft">بيرفع الحل...</span>
                      <span className="text-ink-muted">{progress}%</span>
                    </div>
                    <div className="progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                      <div
                        className="progress-fill"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {error ? <ErrorBox message={error} /> : null}

                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={uploading || files.length === 0}
                  className="btn-primary w-full py-3"
                >
                  {uploading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      بيبعت...
                    </>
                  ) : (
                    <>
                      <UploadCloud size={18} aria-hidden="true" />
                      تسليم الحل
                    </>
                  )}
                </button>
              </>
            )}

            {assessments.length === 0 && error ? <ErrorBox message={error} /> : null}

            <button
              type="button"
              onClick={resetAll}
              disabled={uploading}
              className="min-h-11 w-full text-center text-sm font-semibold text-ink-muted transition-colors hover:text-brand-deep dark:hover:text-blue-300"
            >
              تغيير الكود
            </button>
          </div>
        ) : null}

        {step === "done" ? (
          <div className="py-4 text-center" role="status">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-pill bg-success-50 text-success-700">
              <CheckCircle2 size={36} aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-xl font-bold text-ink">وصلنا حلك</h2>
            <p className="mt-2 text-sm text-ink-soft">
              سيراجع المدرس حلك، وبعد ما يعتمد الدرجة تقدر تشوف نتيجتك من نفس الصفحة بكود الطالب.
            </p>
            <button type="button" onClick={resetAll} className="btn-secondary mt-6">
              تسليم واجب آخر
            </button>
          </div>
        ) : null}
      </div>
      </main>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="alert-error"
    >
      <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
           }
