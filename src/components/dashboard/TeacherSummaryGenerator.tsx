"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SectionCard } from "@/components/dashboard/TeacherUI";
import { createClient } from "@/lib/supabase/client";
import { friendlyClientError } from "@/lib/ai-errors";
import { teacherSummaryTextViolation } from "@/lib/summary-source-core";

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

type Mode = "topic" | "platform" | "text" | "upload";

export default function TeacherSummaryGenerator({ teacherId, teacherSubject }: { teacherId: string; teacherSubject: string }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [topic, setTopic] = useState("");
  // المادة مقفولة على مادة المدرس المختارة: عرض فقط بلا تعديل،
  // والخادم بيرفض أي مادة تانية بـ403 مهما اتبعت.
  const subject = teacherSubject;
  const [mode, setMode] = useState<Mode>("topic");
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
    if (!subject.trim()) {
      setError("حدّد مادتك في حسابك الأول، عشان الملخصات تطلع في مادتك بس.");
      return;
    }
    const subjectViolation =
      teacherSummaryTextViolation(subject, topic) ??
      (mode === "text" ? teacherSummaryTextViolation(subject, sourceText) : null);
    if (subjectViolation) {
      setError(subjectViolation);
      return;
    }
    if (mode === "platform" && !sourcePath) {
      setError("اختار ملفًا من ملفاتك، أو اكتب الموضوع بس وسيب المصدر.");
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
    <SectionCard
      title="ملخص متقدم"
      subtitle="اكتب اسم الموضوع بس وهيتولّد فورًا في مادتك — من بنك أسئلة نظملي الموثّق قدر الإمكان. الملف أو النص اختياري لو عايز الملخص من مادتك أنت."
      icon="notebook"
      tone="violet"
      bodyClassName="p-4 sm:p-5"
    >

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="summary-topic" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
            الموضوع
          </label>
          <input
            id="summary-topic"
            className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            maxLength={200}
            placeholder="مثال: التفاضل — قواعد الاشتقاق"
          />
        </div>
        <div>
          <label htmlFor="summary-subject" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
            المادة
          </label>
          <input
            id="summary-subject"
            className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#f5f8fd,#16243f)] px-3.5 py-2.5 text-sm font-bold text-[light-dark(#0a1e46,#f2f6ff)] outline-none disabled:opacity-60"
            value={subject || "لسه ما حددتش مادتك"}
            readOnly
            aria-readonly="true"
            title="ملخصاتك في مادتك المختارة بس"
          />
          <p className="mt-1.5 text-xs leading-5 text-[light-dark(#5d6d8c,#a9b8d2)]">
            {subject
              ? `حسابك مسجل على ${subject}، فالملخصات هنا لـ${subject} بس.`
              : "حدّد مادتك في حسابك الأول عشان قسم الملخصات يشتغل على مادتك بس."}
          </p>
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">المصدر (اختياري)</legend>
        <div className="nz-seg-tabs overflow-x-auto" role="group" aria-label="مصدر الملخص">
          {(
            [
              { id: "topic" as Mode, label: "موضوع فقط", icon: "spark" },
              { id: "platform" as Mode, label: "من ملفاتك", icon: "link" },
              { id: "text" as Mode, label: "نص", icon: "cursor" },
              { id: "upload" as Mode, label: "ملف جديد", icon: "upload" },
            ] as const
          ).map((option) => {
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={mode === option.id}
                onClick={() => setMode(option.id)}
                className={mode === option.id ? "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] border-[#1457e6] font-bold text-[light-dark(#0d43b8,#9dc2ff)]" : "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]"}
              >
                <DemoIcon name={option.icon} size={15} aria-hidden="true" />
                {option.label}
              </button>
            );
          })}
        </div>

        {mode === "topic" ? (
          <p className="mt-3 flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#c3d4f5,#35507f)] bg-[light-dark(#f5f9ff,#101b31)] text-[light-dark(#0d43b8,#9dc2ff)] text-xs leading-6">
            اسم الموضوع كفاية. الملخص هيتبني على مادة موثّقة من بنك أسئلة نظملي عن الموضوع قدر الإمكان ويتوسم «من بنك أسئلة نظملي»، ولو مفيش مادة كفاية هيتوسم «موضوع فقط» بصراحة.
          </p>
        ) : null}

        {mode === "platform" ? (
          <div className="mt-3">
            {noPlatformFiles ? (
              <p className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#c3d4f5,#35507f)] bg-[light-dark(#f5f9ff,#101b31)] text-[light-dark(#0d43b8,#9dc2ff)] text-xs leading-6">
                مفيش ملفات على المنصة بعد. اكتب الموضوع بس من «موضوع فقط»، أو ارفع ملفًا من «ملف جديد»، أو الزق نصًا.
              </p>
            ) : (
              <select
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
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
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 min-h-32"
              value={sourceText}
              onChange={(event) => setSourceText(event.target.value)}
              maxLength={20000}
              placeholder="الزق نص الدرس أو نموذج الإجابة"
              aria-label="نص المادة"
            />
            <p className="mt-1 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">حتى 20 ألف حرف.</p>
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
              className="nz-ghost-btn w-full justify-center py-3"
            >
              <DemoIcon name="upload" size={16} aria-hidden="true" />
              {file ? file.name : "اختار ملفًا (PDF أو صورة)"}
            </button>
          </div>
        ) : null}
      </fieldset>

      {error ? (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]"
        >
          <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}

      <button type="button" onClick={() => void handleGenerate()} disabled={loading} className="nz-btn nz-sm mt-4 w-full py-3">
        {loading ? <DemoIcon name="loader" size={18} className="animate-spin" aria-hidden="true" /> : <DemoIcon name="spark" size={18} aria-hidden="true" />}
        {stage === "upload" ? "بيرفع الملف..." : stage === "generate" ? "بنجهّز الملخص (ممكن ياخد دقيقة)..." : "جهّز الملخص"}
      </button>
    </SectionCard>
  );
}
