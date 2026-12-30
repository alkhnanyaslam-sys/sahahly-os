"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useEffect, useState } from "react";
import { EmptyState, SectionCard } from "@/components/dashboard/TeacherUI";
import { toArabicDigits } from "@/lib/utils";
import { BankScopeFields, LockedSubjectField, PartialMultiSelect, type PublicPartial } from "@/components/dashboard/TeacherBankScope";
import type { TeacherBankScope } from "@/lib/teacher-bank-core";

interface ParsedQuestion {
  prompt: string;
  options: string[];
  correct_index: number | null;
  points: number;
  question_type?: "mcq" | "essay";
  model_answer?: string | null;
  explanation?: string | null;
  bank_question_id?: string | null;
}

interface SavedQuestion {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  correct_index: number | null;
  points: number;
  question_type?: "mcq" | "essay";
  model_answer?: string | null;
  explanation?: string | null;
  bank_question_id?: string | null;
}

const PASTE_SAMPLE = `س: ما وحدة قياس شدة التيار الكهربي؟
أ) الفولت
ب) الأمبير *
ج) الأوم
د) الواط
موديل: الأمبير هو وحدة شدة التيار الكهربي.
شرح: الأمبير بيقيس معدل مرور الشحنة، فهو وحدة شدة التيار.

س: المقاومة الكهربية بتقيس إيه؟
أ) فرق الجهد
ب) شدة التيار
ج) معارضة مرور التيار *
د) القدرة

مقالي: اشرح الفرق بين التيار والجهد مع مثال [5]
موديل: التيار مقدار الشحنة المارة في الثانية، والجهد فرق الطاقة لكل شحنة.`;

export default function QuestionsEditor({
  assessmentId,
  initialQuestions,
  initialPublishedAt = null,
  expectedQuestionCount = null,
  lockedSubject = "",
}: {
  assessmentId: string;
  lockedSubject?: string;
  initialQuestions: SavedQuestion[];
  initialPublishedAt?: string | null;
  expectedQuestionCount?: number | null;
}) {
  const [source, setSource] = useState<"bank" | "ai" | "import" | "manual">("bank");
  const [scope, setScope] = useState<TeacherBankScope>({ grade: 3, system: "general", track: null });
  const [partials, setPartials] = useState<PublicPartial[]>([]);
  const [partialsLoading, setPartialsLoading] = useState(false);
  const [partialIds, setPartialIds] = useState<string[]>([]);
  const [freeText, setFreeText] = useState("");
  const [countText, setCountText] = useState(String(expectedQuestionCount ?? 10));
  const [difficulty, setDifficulty] = useState("medium");
  const [essayCount, setEssayCount] = useState("0");
  const [manual, setManual] = useState({ prompt: "", options: ["", "", "", ""], correct: 0, essay: false, model: "", explanation: "", points: "1" });
  const [format, setFormat] = useState<"paste" | "csv">("paste");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ParsedQuestion[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<"preview" | "save" | "publish" | "bank" | "ai" | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(initialPublishedAt);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedQuestion[]>(initialQuestions);

  useEffect(() => {
    if (!lockedSubject) return;
    let alive = true; setPartialsLoading(true);
    const params = new URLSearchParams({ subject: lockedSubject, grade: String(scope.grade), system: scope.system, generator_mode: "1" });
    if (scope.track) params.set("track", scope.track);
    fetch(`/api/teacher/bank/lessons?${params}`).then(async (r) => {
      const data = await r.json().catch(() => ({}));
      if (!alive) return;
      const list = Array.isArray(data.partials) ? data.partials : [];
      setPartials(list); setPartialIds((cur) => cur.filter((id) => list.some((x: PublicPartial) => x.id === id)));
    }).catch(() => alive && setPartials([])).finally(() => alive && setPartialsLoading(false));
    return () => { alive = false; };
  }, [lockedSubject, scope]);

  async function previewFromBank() {
    const count = Math.min(60, Math.max(1, Number(countText) || 10));
    setBusy("bank"); setErrors([]); setMessage(null);
    try {
      const response = await fetch("/api/teacher/bank/paper", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        subject: lockedSubject, partial_ids: partialIds, free_text: freeText.trim() || null, count,
        total_marks: count, allow_figures: false, difficulty: difficulty === "all" ? null : difficulty,
        generator_mode: true, grade: scope.grade, system: scope.system, track: scope.track,
      })});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setErrors([data.error ?? "مقدرناش نجيب أسئلة من البنك."]); return; }
      const questions = (data.questions ?? []).map((q: any) => ({
        prompt: q.passage ? `${q.passage}\n\n${q.question}` : q.question,
        options: q.options ?? [], correct_index: q.correct_index ?? null,
        points: q.marks ?? 1, question_type: "mcq" as const, model_answer: q.answer ?? null,
        explanation: q.explanation ?? null, bank_question_id: q.id ?? null,
      })).filter((q: ParsedQuestion) => q.options.length >= 2 && q.correct_index !== null);
      if (!questions.length) { setErrors(["مفيش أسئلة جاهزة في الاختيار ده. وسّع الجزئيات أو جرّب توليد AI."]); return; }
      setPreview(questions);
      if (questions.length < count) setMessage(`لقينا ${questions.length} سؤال جاهز من ${count}. راجعهم أو وسّع الاختيار.`);
    } catch { setErrors(["مفيش اتصال. جرّب تاني."]); } finally { setBusy(null); }
  }

  async function previewFromAi() {
    const labels = partials.filter((x) => partialIds.includes(x.id)).map((x) => x.label);
    const topic = [freeText.trim(), ...labels].filter(Boolean).join("، ") || `منهج ${lockedSubject}`;
    setBusy("ai"); setErrors([]); setMessage(null);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/questions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        mode: "generate", topic, count: Math.min(30, Math.max(1, Number(countText) || 10)),
        difficulty: difficulty === "all" ? "medium" : difficulty, essay_count: Number(essayCount) || 0,
      })});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setErrors([data.error ?? "مقدرناش نولّد الأسئلة."]); return; }
      setPreview(data.questions ?? []);
    } catch { setErrors(["مفيش اتصال. جرّب تاني."]); } finally { setBusy(null); }
  }

  async function savePreview() {
    if (!preview?.length) return;
    setBusy("save"); setErrors([]);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/questions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "save_structured", questions: preview }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setErrors(data.errors ?? [data.error ?? "مقدرناش نحفظ الأسئلة."]); return; }
      setMessage(`اتحفظ ${data.saved ?? preview.length} سؤال. راجعهم تحت وبعدين انشر للطلاب.`);
      setPreview(null);
      const refreshed = await fetch(`/api/assessments/${assessmentId}/questions`).then((r) => r.json());
      setSaved((refreshed?.questions ?? []) as SavedQuestion[]);
    } catch { setErrors(["مفيش اتصال. جرّب تاني."]); } finally { setBusy(null); }
  }

  function addManual() {
    if (!manual.prompt.trim()) { setErrors(["اكتب نص السؤال."]); return; }
    const options = manual.options.map((x) => x.trim()).filter(Boolean);
    if (!manual.essay && options.length < 2) { setErrors(["اكتب اختيارين على الأقل."]); return; }
    setPreview((cur) => [...(cur ?? []), {
      prompt: manual.prompt.trim(), options: manual.essay ? [] : options,
      correct_index: manual.essay ? null : Math.min(manual.correct, options.length - 1),
      points: Number(manual.points) || 1, question_type: manual.essay ? "essay" : "mcq",
      model_answer: manual.model.trim() || null,
      explanation: manual.explanation.trim() || null,
      bank_question_id: null,
    }]);
    setManual({ prompt: "", options: ["", "", "", ""], correct: 0, essay: false, model: "", explanation: "", points: "1" });
    setErrors([]);
  }

  async function call(mode: "preview" | "save") {
    if (!text.trim()) {
      setErrors(["الصق الأسئلة الأول."]);
      return;
    }
    setBusy(mode);
    setMessage(null);
    setErrors([]);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, format, text }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        questions?: ParsedQuestion[];
        errors?: string[];
        error?: string;
        saved?: number;
        status?: "draft" | "published";
        published_at?: string | null;
      };

      if (!response.ok) {
        setErrors(data.errors ?? [data.error ?? "حصل خطأ. جرّب تاني."]);
        setPreview(null);
        return;
      }

      if (mode === "preview") {
        setPreview(data.questions ?? []);
        setErrors(data.errors ?? []);
        return;
      }

      if (data.published_at) setPublishedAt(data.published_at);
      setMessage(
        data.status === "published"
          ? `اتحفظ ${data.saved ?? 0} سؤال. التقييم منشور للطلاب بالفعل.`
          : `اتحفظ ${data.saved ?? 0} سؤال، والتقييم لسه مسودة وما وصلش للطلاب. اضغط «انشر للطلاب» لما تخلص.`
      );
      setPreview(null);
      setText("");
      const refreshed = await fetch(`/api/assessments/${assessmentId}/questions`).then((r) => r.json());
      setSaved((refreshed?.questions ?? []) as SavedQuestion[]);
    } catch {
      setErrors(["مفيش اتصال. جرّب تاني."]);
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    setBusy("publish");
    setMessage(null);
    setErrors([]);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/publish`, {
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        published_at?: string | null;
        questions_count?: number;
        already_published?: boolean;
      };
      if (!response.ok) {
        setErrors([data.error ?? "مقدرناش ننشر التقييم. جرّب تاني."]);
        return;
      }
      setPublishedAt(data.published_at ?? new Date().toISOString());
      setMessage(
        data.already_published
          ? "التقييم منشور للطلاب بالفعل."
          : `اتنشر التقييم للطلاب ووصلهم إشعار على الشاشة (${data.questions_count ?? saved.length} سؤال).`
      );
    } catch {
      setErrors(["مفيش اتصال. جرّب تاني."]);
    } finally {
      setBusy(null);
    }
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setErrors(["حجم الملف أكبر من 1 ميجابايت. قسّمه أو صغّره."]);
      return;
    }
    const content = await file.text();
    setText(content);
    setFormat("csv");
    setPreview(null);
    setErrors([]);
    setMessage(null);
  }

  return (
    <div className="space-y-5">
      <SectionCard title="ضيف أسئلة التقييم" subtitle="مش لازم تكتب حرف حرف — اختار الطريقة الأسهل، عاين، اعتمد، وبعدين انشر" icon="listChecks" tone="blue" bodyClassName="p-4 sm:p-5">
        <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="طريقة إضافة الأسئلة">
          {[
            ["bank", "من بنك مادتي", "أسئلة جاهزة من جزئيات تختارها"],
            ["ai", "توليد AI", "اكتب الموضوع وعدد الأسئلة بس"],
            ["import", "رفع أو لصق", "ملف CSV أو أسئلة جاهزة عندك"],
            ["manual", "كتابة يدوية", "اختيارية لو عاوز سؤال خاص"],
          ].map(([value, title, body]) => (
            <button key={value} type="button" aria-pressed={source === value} onClick={() => { setSource(value as typeof source); setPreview(null); setErrors([]); }}
              className={`rounded-[14px] border-2 p-3 text-start ${source === value ? "border-[#1457e6] bg-[light-dark(#eef4ff,#16294d)]" : "border-[light-dark(#e2e8f4,#263453)]"}`}>
              <b className="block text-sm">{title}</b><span className="mt-1 block text-xs leading-5 opacity-75">{body}</span>
            </button>
          ))}
        </div>

        {(source === "bank" || source === "ai") ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <LockedSubjectField subject={lockedSubject || "مادتك"} />
              <BankScopeFields scope={scope} onChange={setScope} />
            </div>
            <PartialMultiSelect partials={partials} selectedIds={partialIds} onChange={setPartialIds} loading={partialsLoading} />
            <label className="block text-sm"><span className="mb-1.5 block font-semibold">أو اكتب عاوز الاختبار على إيه بالظبط</span>
              <input value={freeText} onChange={(e) => setFreeText(e.target.value)} placeholder="مثال: النهايات والاتصال مع بعض" className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm outline-none focus:border-[#1457e6]" />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-semibold">عدد الأسئلة<input type="number" min={1} max={source === "ai" ? 30 : 60} value={countText} onChange={(e) => setCountText(e.target.value)} className="mt-1.5 w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 outline-none focus:border-[#1457e6]" /></label>
              <label className="text-sm font-semibold">المستوى<select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="mt-1.5 w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 outline-none focus:border-[#1457e6]"><option value="all">متدرج</option><option value="easy">سهل</option><option value="medium">متوسط</option><option value="hard">صعب</option><option value="expert">متفوق</option></select></label>
              {source === "ai" ? <label className="text-sm font-semibold">منهم مقالي<input type="number" min={0} max={10} value={essayCount} onChange={(e) => setEssayCount(e.target.value)} className="mt-1.5 w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 outline-none focus:border-[#1457e6]" /></label> : null}
            </div>
            <button type="button" disabled={busy !== null} onClick={() => void (source === "bank" ? previewFromBank() : previewFromAi())} className="nz-btn nz-sm px-4 py-2 text-sm">
              {busy === source ? <DemoIcon name="loader" size={15} className="animate-spin" /> : <DemoIcon name="eye" size={15} />}
              {source === "bank" ? "هات أسئلة من البنك للمعاينة" : "ولّد الأسئلة للمعاينة"}
            </button>
          </div>
        ) : null}

        {source === "manual" ? (
          <div className="space-y-3">
            <textarea value={manual.prompt} onChange={(e) => setManual({ ...manual, prompt: e.target.value })} rows={3} placeholder="نص السؤال" className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm outline-none focus:border-[#1457e6]" />
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={manual.essay} onChange={(e) => setManual({ ...manual, essay: e.target.checked })} /> سؤال مقالي</label>
            {!manual.essay ? manual.options.map((option, i) => (
              <label key={i} className="flex items-center gap-2 text-sm"><input type="radio" name="manual-correct" checked={manual.correct === i} onChange={() => setManual({ ...manual, correct: i })} aria-label={`الاختيار ${i + 1} هو الصح`} />
                <input value={option} onChange={(e) => { const options = [...manual.options]; options[i] = e.target.value; setManual({ ...manual, options }); }} placeholder={`الاختيار ${i + 1}`} className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 outline-none focus:border-[#1457e6]" />
              </label>
            )) : null}
            <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
              <input value={manual.model} onChange={(e) => setManual({ ...manual, model: e.target.value })} placeholder="الموديل / نموذج الإجابة (اختياري)" className="rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm outline-none focus:border-[#1457e6]" />
              <input type="number" min={1} value={manual.points} onChange={(e) => setManual({ ...manual, points: e.target.value })} aria-label="درجة السؤال" className="rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm outline-none focus:border-[#1457e6]" />
            </div>
            <textarea value={manual.explanation} onChange={(e) => setManual({ ...manual, explanation: e.target.value })} rows={2} placeholder="شرح الإجابة — هيشوفه الطالب بعد ما يخلص وتظهر نتيجته (اختياري)" className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm outline-none focus:border-[#1457e6]" />
            <button type="button" onClick={addManual} className="nz-btn nz-sm px-4 py-2 text-sm">ضيف السؤال للمعاينة</button>
          </div>
        ) : null}

        {source === "import" ? (<>
        <div className="nz-seg-tabs overflow-x-auto" role="group" aria-label="طريقة إدخال الأسئلة">
          <button
            type="button"
            aria-pressed={format === "paste"}
            onClick={() => setFormat("paste")}
            className={format === "paste" ? "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] border-[#1457e6] font-bold text-[light-dark(#0d43b8,#9dc2ff)]" : "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]"}
          >
            لصق الأسئلة
          </button>
          <button
            type="button"
            aria-pressed={format === "csv"}
            onClick={() => setFormat("csv")}
            className={format === "csv" ? "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)] border-[#1457e6] font-bold text-[light-dark(#0d43b8,#9dc2ff)]" : "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold text-[light-dark(#5d6d8c,#a9b8d2)]"}
          >
            ملف CSV
          </button>
          <label className="nz-ghost-btn ms-auto cursor-pointer">
            اختار ملف
            <input type="file" accept=".csv,text/csv,text/plain" onChange={onFile} className="hidden" />
          </label>
        </div>

        <p className="mt-3 text-xs leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
          {format === "paste" ? (
            <>
              سطر «س:» بيبدأ سؤال اختياري، وكل خيار في سطر لوحده (أ) ب) ج) أو -) وحط <span className="font-bold">*</span> في
              آخر الخيار الصح. والسؤال المقالي سطر واحد: «مقالي: نص السؤال [5]» والرقم درجته، وانت اللي بتصححه. بعد أي سؤال اكتب «موديل: ...» لنموذج إجابته و«شرح: ...» لشرح هيشوفه الطالب بعد النتيجة.
              سيب سطر فاضي بين كل سؤال والتاني.
            </>
          ) : (
            <>
              الأعمدة: السؤال، وبعده الخيارات، وبعدهم رقم الخيار الصح (1 للأول)، وأخيرًا الدرجة اختياري، وعمود explanation للشرح لو سطر العناوين موجود. سطر العناوين
              اختياري.
            </>
          )}
        </p>

        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setPreview(null);
            setErrors([]);
            setMessage(null);
          }}
          dir={format === "csv" ? "ltr" : "rtl"}
          rows={14}
          placeholder={format === "paste" ? PASTE_SAMPLE : "question,option1,option2,option3,option4,correct,points,explanation"}
          className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-3 w-full font-mono text-sm leading-7"
        />

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void call("preview")}
            disabled={busy !== null}
            className="nz-ghost-btn px-4 py-2 text-sm"
          >
            {busy === "preview" ? <DemoIcon name="loader" size={15} className="animate-spin" /> : <DemoIcon name="eye" size={15} />}
            اعرض قبل الحفظ
          </button>
          <button
            type="button"
            onClick={() => void call("save")}
            disabled={busy !== null || preview === null || errors.length > 0}
            className="nz-btn nz-sm px-4 py-2 text-sm"
          >
            {busy === "save" ? <DemoIcon name="loader" size={15} className="animate-spin" /> : <DemoIcon name="save" size={15} />}
            احفظ الأسئلة
          </button>
        </div>

        </>) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[14px] border border-[light-dark(#e2e8f4,#263453)] p-3">
          <p className="min-w-0 flex-1 text-sm font-bold leading-7">
            {publishedAt
              ? "منشور للطلاب"
              : saved.length === 0
                ? "مسودة: لسه ما اتنشرش للطلاب — ضيف الأسئلة واحفظها الأول."
                : expectedQuestionCount && saved.length !== expectedQuestionCount
                  ? `مسودة: لسه ما اتنشرش للطلاب — المحفوظ ${saved.length} من ${expectedQuestionCount} سؤال.`
                  : "مسودة جاهزة: لسه ما اتنشرش للطلاب."}
          </p>
          {!publishedAt ? (
            <button
              type="button"
              onClick={() => void publish()}
              disabled={busy !== null || saved.length === 0 || Boolean(expectedQuestionCount && saved.length !== expectedQuestionCount)}
              className="nz-btn nz-sm px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === "publish" ? <DemoIcon name="loader" size={15} className="animate-spin" /> : <DemoIcon name="send" size={15} />}
              انشر للطلاب
            </button>
          ) : null}
        </div>

        {message ? (
          <p role="status" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)] mt-3">
            <DemoIcon name="checkCircle" size={16} /> {message}
          </p>
        ) : null}
      </SectionCard>

      {errors.length > 0 ? (
        <section role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)] flex-col p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-danger-700">
            <DemoIcon name="alert" size={16} /> مش هنحفظ غير لما كل الأسطر تبقى مفهومة
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1 text-sm leading-6 text-danger-700">
            {errors.slice(0, 20).map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {preview && preview.length > 0 ? (
        <SectionCard title={`معاينة: ${toArabicDigits(preview.length)} سؤال`} subtitle="لسه ما اتحفظوش — راجعهم وبعدين احفظ" icon="eye" tone="amber" bodyClassName="p-4 sm:p-5">
          <ol className="space-y-3">
            {preview.map((question, index) => (
              <li key={index} className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] p-3">
                <p className="text-sm font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
                  {index + 1}. {question.prompt}
                </p>
                {question.question_type === "essay" ? (
                  <p className="mt-2 text-sm font-bold">سؤال مقالي — {question.points} درجة، تصحيحك انت</p>
                ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {question.options.map((option, optionIndex) => (
                    <li
                      key={optionIndex}
                      className={`flex items-center gap-1.5 rounded-[12px] px-2.5 py-1.5 ${
                        optionIndex === question.correct_index
                          ? "bg-[light-dark(#e6f5ec,#0f2c1c)] font-extrabold text-[light-dark(#14663a,#7fe3ae)]"
                          : "text-[light-dark(#334155,#c3d2ea)]"
                      }`}
                    >
                      {optionIndex === question.correct_index ? <DemoIcon name="check" size={14} aria-hidden="true" /> : null}
                      {option}
                    </li>
                  ))}
                </ul>
                )}
                {question.model_answer ? <p className="mt-2 text-sm"><b>الموديل:</b> {question.model_answer}</p> : null}
                {question.explanation ? <p className="mt-2 text-sm leading-7"><b>الشرح:</b> {question.explanation}</p> : null}
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={busy !== null || errors.length > 0} onClick={() => void savePreview()} className="nz-btn nz-sm px-4 py-2 text-sm">
              {busy === "save" ? <DemoIcon name="loader" size={15} className="animate-spin" /> : <DemoIcon name="save" size={15} />}
              اعتماد وحفظ الأسئلة
            </button>
            <button type="button" onClick={() => setPreview(null)} className="nz-ghost-btn px-4 py-2 text-sm">إلغاء المعاينة</button>
          </div>
        </SectionCard>
      ) : null}

      <SectionCard title={`الأسئلة المحفوظة (${toArabicDigits(saved.length)})`} icon="listChecks" tone="teal">
        {saved.length === 0 ? (
          <EmptyState icon="listChecks" tone="teal" title="لسه مفيش أسئلة" body="اختار من البنك أو ولّد أو ارفع، عاين الأسئلة، وبعدين اعتمدها." />
        ) : (
          <ol className="space-y-2 p-4 sm:p-5">
            {saved.map((question) => (
              <li key={question.id} className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] p-3 text-sm">
                <p className="font-semibold text-[light-dark(#0a1e46,#f2f6ff)]">
                  {question.position}. {question.prompt}
                </p>
                {question.question_type === "essay" ? (
                  <p className="mt-1.5 font-bold">سؤال مقالي — {question.points} درجة، تصحيحك انت</p>
                ) : (
                  <p className="mt-1.5 flex items-center gap-1.5 font-bold text-[light-dark(#14663a,#7fe3ae)]">
                    <DemoIcon name="check" size={14} aria-hidden="true" />
                    الصح: {question.correct_index === null ? "—" : question.options[question.correct_index] ?? "—"}
                  </p>
                )}
                {question.model_answer ? <p className="mt-1.5 text-sm"><b>الموديل:</b> {question.model_answer}</p> : null}
                {question.explanation ? <p className="mt-1.5 text-sm leading-7"><b>الشرح:</b> {question.explanation}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </SectionCard>
    </div>
  );
}
