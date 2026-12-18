"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, FileUp, Link2, Loader2, Sparkles, TextCursorInput } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { friendlyClientError } from "@/lib/ai-errors";

const SOURCE_BUCKET = "mark-schemes";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

interface SourceOption {
  path: string;
  label: string;
}

interface SourceLists {
  schemes: SourceOption[];
  files: SourceOption[];
}

type Mode = "platform" | "text" | "upload";

export default function TeacherSummaryGenerator({ teacherId, teacherSubject }: { teacherId: string; teacherSubject: string }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [topic, setTopic] = useState("");
  const [subject, setSubject] = useState(teacherSubject);
  const [mode, setMode] = useState<Mode>("platform");
  const [lists, setLists] = useState<SourceLists>({ schemes: [], files: [] });
  const [sourcePath, setSourcePath] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState<"upload" | "generate" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/teacher/summaries/sources");
        if (!response.ok) return;
        const data = (await response.json()) as SourceLists;
        if (!cancelled) {
          setLists({ schemes: data.schemes ?? [], files: data.files ?? [] });
          const first = (data.schemes ?? [])[0] ?? (data.files ?? [])[0];
          if (first) setSourcePath(first.path);
        }
      } catch {
        // القائمة اختيارية: المدرس يقدر يلصق نصًا أو يرفع ملفًا جديدًا.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const platformOptions = [...lists.schemes, ...lists.files];
  const noPlatformFiles = platformOptions.length === 0;

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    if (!(picked.type in ACCEPTED_TYPES)) {
      setError("صيغة الملف مش مدعومة. اللي بنقبله: JPG, PNG, WEBP, PDF.");
      return;
    }
    if (picked.size > MAX_FILE_SIZE) {
      setError("حجم الملف أكبر من 10 ميجابايت.");
      return;
    }
    setFile(picked);
  }

  async function handleGenerate() {
    setError(null);

    if (!topic.trim()) {
      setError("اكتب الموضوع اللي عايز ملخصًا له.");
      return;
    }
    if (mode === "platform" && !sourcePath) {
      setError("اختار ملفًا من ملفاتك، أو الزق نصًا، أو ارفع ملفًا.");
      return;
    }
    if (mode === "text" && !sourceText.trim()) {
      setError("الزق نص المادة.");
      return;
    }
    if (mode === "upload" && !file) {
      setError("اختار الملف.");
      return;
    }

    setLoading(true);
    try {
      let uploadedPath: string | undefined;

      if (mode === "upload" && file) {
        setStage("upload");
        const extension = ACCEPTED_TYPES[file.type] ?? "pdf";
        uploadedPath = `${teacherId}/summary-sources/${crypto.randomUUID()}.${extension}`;
        const supabase = createClient();
        const { error: uploadError } = await supabase.storage
          .from(SOURCE_BUCKET)
          .upload(uploadedPath, file, { contentType: file.type, upsert: false });
        if (uploadError) {
          setError("مقدرناش نرفع الملف. جرّب تاني.");
          return;
        }
      }

      setStage("generate");
      const response = await fetch("/api/teacher/summaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: topic.trim(),
          subject: subject.trim() || undefined,
          ...(mode === "text" ? { source_text: sourceText.trim() } : {}),
          ...(mode === "platform" ? { source_file_path: sourcePath } : {}),
          ...(uploadedPath ? { source_file_path: uploadedPath } : {}),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; id?: string };
      if (!response.ok || !body.id) {
        setError(friendlyClientError(body.error, "مقدرناش نعمل الملخص. جرّب تاني."));
        return;
      }
      router.push(`/dashboard/summaries/${body.id}`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setLoading(false);
      setStage(null);
    }
  }

  return (
    <div className="card p-5 sm:p-6">
      <h2 className="text-base font-bold text-ink">ملخص متقدم</h2>
      <p className="mt-1 text-xs leading-6 text-ink-muted">
        دقيق ومبني على المادة نفسها: تعريفات بصيغتها، قوانين بشروطها، أمثلة محلولة، وأخطاء الطلاب وسببها.
        ولازم مصدر — ملف من ملفاتك على المنصة، أو نص تلصقه، أو ملف ترفعه.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="summary-topic" className="label">
            الموضوع
          </label>
          <input
            id="summary-topic"
            className="input"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            maxLength={200}
            placeholder="مثال: التفاضل — قواعد الاشتقاق"
          />
        </div>
        <div>
          <label htmlFor="summary-subject" className="label">
            المادة
          </label>
          <input
            id="summary-subject"
            className="input"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            maxLength={100}
          />
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className="label">المصدر</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "platform" as Mode, label: "من ملفاتك", icon: Link2 },
              { id: "text" as Mode, label: "نص", icon: TextCursorInput },
              { id: "upload" as Mode, label: "ملف جديد", icon: FileUp },
            ] as const
          ).map((option) => {
            const Icon = option.icon;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setMode(option.id)}
                className={cn(
                  "flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-2 text-sm font-semibold transition-colors",
                  mode === option.id ? "border-sky-500 bg-sky-50 text-sky-900" : "border-line bg-white text-ink-soft"
                )}
              >
                <Icon size={15} aria-hidden="true" />
                {option.label}
              </button>
            );
          })}
        </div>

        {mode === "platform" ? (
          <div className="mt-3">
            {noPlatformFiles ? (
              <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-6 text-ink-soft">
                مفيش ملفات على المنصة بعد. ارفع ملفًا من «ملف جديد»، أو الزق نصًا.
              </p>
            ) : (
              <select
                className="input"
                value={sourcePath}
                onChange={(event) => setSourcePath(event.target.value)}
                aria-label="ملف من ملفاتك"
              >
                {lists.schemes.length > 0 ? (
                  <optgroup label="نماذج إجابة الواجبات والامتحانات">
                    {lists.schemes.map((item) => (
                      <option key={item.path} value={item.path}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {lists.files.length > 0 ? (
                  <optgroup label="ملفات رفعتها لمولّد الامتحانات">
                    {lists.files.map((item) => (
                      <option key={item.path} value={item.path}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
            )}
          </div>
        ) : null}

        {mode === "text" ? (
          <div className="mt-3">
            <textarea
              className="input min-h-32"
              value={sourceText}
              onChange={(event) => setSourceText(event.target.value)}
              maxLength={20000}
              placeholder="الزق نص الدرس أو نموذج الإجابة"
              aria-label="نص المادة"
            />
            <p className="mt-1 text-[11px] text-ink-muted">حتى 20 ألف حرف.</p>
          </div>
        ) : null}

        {mode === "upload" ? (
          <div className="mt-3">
            <input
              ref={fileInputRef}
              type="file"
              accept={Object.keys(ACCEPTED_TYPES).join(",")}
              onChange={handleFileChange}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary w-full justify-center py-3"
            >
              <FileUp size={16} aria-hidden="true" />
              {file ? file.name : "اختار ملفًا (PDF أو صورة)"}
            </button>
          </div>
        ) : null}
      </fieldset>

      {error ? (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-danger-100 bg-danger-50 px-3 py-2 text-sm text-danger-700"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}

      <button type="button" onClick={() => void handleGenerate()} disabled={loading} className="btn-student mt-4 w-full py-3">
        {loading ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
        {stage === "upload" ? "بيرفع الملف..." : stage === "generate" ? "بنجهّز الملخص (ممكن ياخد دقيقة)..." : "جهّز الملخص"}
      </button>
    </div>
  );
}
