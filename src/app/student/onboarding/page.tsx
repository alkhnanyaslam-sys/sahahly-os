"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Loader2, TriangleAlert } from "lucide-react";
import AuthShell from "@/components/AuthShell";

/**
 * تأهيل الطالب بعد إنشاء الحساب وتأكيد البريد (أو دخول Google وكوده):
 * عمرك وصفك ← النظام والشعبة والترم ← تأكيد «ابدأ التعلم».
 * مفيش خطوة اختيار مواد نهائيًا: كل مواد الصف والشعبة بتفتح تلقائيًا.
 * قبل التأكيد تحذير حازم وإقرار، وبعده البيانات مقفولة من حسابه
 * (الفرض خادمي في /api/student/profile و/api/student/track).
 */

interface System { id: string; country: string; name: string }
interface Stage { id: string; system_id: string; name: string }
interface Grade { id: string; stage_id: string; name: string; has_tracks: boolean }
interface Track { id: string; grade_id: string; name: string }
interface Options {
  systems: System[];
  stages: Stage[];
  grades: Grade[];
  tracks: Track[];
}
interface ProfileState {
  email: string | null;
  exists: boolean;
  complete: boolean;
  current_term: string;
  profile: {
    full_name: string;
    age: number;
    study_language: string;
    whatsapp: string;
    country: string;
  } | null;
}

const LANGUAGES = [
  { code: "ar", label: "العربية" },
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
] as const;

const TERMS = [
  { code: "term1", label: "الفصل الدراسي الأول" },
  { code: "term2", label: "الفصل الدراسي الثاني" },
  { code: "full_year", label: "العام كاملًا" },
] as const;

const STEP_TITLES = ["الصف الدراسي", "النظام والفصل", "الجاهزية"];

export default function StudentOnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [profileState, setProfileState] = useState<ProfileState | null>(null);

  const [age, setAge] = useState("");
  const [fullName, setFullName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [language, setLanguage] = useState("ar");
  const [systemId, setSystemId] = useState("");
  const [stageId, setStageId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [trackId, setTrackId] = useState("");
  const [term, setTerm] = useState("full_year");
  const [acknowledged, setAcknowledged] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [optionsRes, profileRes] = await Promise.all([
          fetch("/api/student/options?public=1", { signal: AbortSignal.timeout(10_000) }),
          fetch("/api/student/profile", { signal: AbortSignal.timeout(10_000) }),
        ]);
        if (profileRes.status === 401) {
          router.replace("/student/login");
          return;
        }
        if (!optionsRes.ok || !profileRes.ok) throw new Error("failed");
        const optionsData = (await optionsRes.json()) as Options;
        const profileData = (await profileRes.json()) as ProfileState;
        if (!alive) return;
        if (profileData.complete) {
          router.replace("/student");
          return;
        }
        setOptions(optionsData);
        setProfileState(profileData);
        if (profileData.profile) {
          setAge(String(profileData.profile.age));
          setLanguage(profileData.profile.study_language || "ar");
        }
        setTerm(profileData.current_term || "full_year");
        const egypt = optionsData.systems.filter((s) => s.country === "مصر");
        if (egypt[0]) setSystemId(egypt[0].id);
      } catch {
        if (alive) setLoadError("مقدرناش نحمّل خيارات الصفوف. الخادم مشغول دلوقتي.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt, router]);

  const egyptSystems = useMemo(
    () => (options?.systems ?? []).filter((s) => s.country === "مصر"),
    [options]
  );
  const stages = useMemo(
    () => (options?.stages ?? []).filter((s) => s.system_id === systemId),
    [options, systemId]
  );
  const grades = useMemo(
    () => (options?.grades ?? []).filter((g) => g.stage_id === stageId),
    [options, stageId]
  );
  const selectedGrade = grades.find((g) => g.id === gradeId) ?? null;
  const tracks = useMemo(
    () => (options?.tracks ?? []).filter((t) => t.grade_id === gradeId),
    [options, gradeId]
  );
  const gradeHasTracks = Boolean(selectedGrade?.has_tracks || tracks.length > 0);
  const needsProfileFields = profileState !== null && !profileState.exists;

  const systemName = egyptSystems.find((s) => s.id === systemId)?.name ?? "";
  const stageName = stages.find((s) => s.id === stageId)?.name ?? "";
  const trackName = tracks.find((t) => t.id === trackId)?.name ?? "";
  const termLabel = TERMS.find((t) => t.code === term)?.label ?? "";

  function validateStep(): string | null {
    if (step === 0) {
      const n = Number(age);
      if (!Number.isInteger(n) || n < 5 || n > 80) return "اكتب عمرك بين 5 و80.";
      if (!stageId) return "اختار المرحلة الدراسية.";
      if (!gradeId) return "اختار الصف الدراسي.";
      if (needsProfileFields) {
        if (fullName.trim().length < 2) return "اكتب اسمك.";
        if (whatsapp.replace(/[^\d]/g, "").length < 8) return "رقم الواتساب مش مظبوط.";
      }
    }
    if (step === 1) {
      if (!systemId) return "اختار النظام التعليمي.";
      if (!stageId || !gradeId) return "اختار مرحلتك وصفك على النظام ده.";
      if (gradeHasTracks && !trackId) return "اختار الشعبة.";
    }
    return null;
  }

  function next() {
    const problem = validateStep();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setStep((s) => Math.min(s + 1, 2));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!acknowledged) {
      setError("لازم تقرّ إن بيانات صفك صحيحة قبل ما تبدأ.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/student/profile", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acknowledged: true,
          age: Number(age),
          study_language: language,
          ...(needsProfileFields
            ? { full_name: fullName.trim(), whatsapp: whatsapp.trim(), country: "مصر" }
            : {}),
          system_id: systemId || null,
          stage_id: stageId || null,
          grade_id: gradeId,
          track_id: gradeHasTracks ? trackId : null,
          current_term: term,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "مقدرناش نحفظ بياناتك. جرّب تاني.");
        setSubmitting(false);
        return;
      }
      router.replace("/student");
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      audience="student"
      step={step + 2}
      title="كمّل تأهيلك في نظملي"
      subtitle="صفك ونظامك وفصلك بيفتحوا كل موادك تلقائيًا — مفيش اختيار مواد."
    >
      <div className="mt-6">
        {loading ? (
          <div className="space-y-4 py-6" aria-busy="true" aria-live="polite">
            <div className="skeleton h-7 w-1/2" />
            <div className="skeleton h-11 w-full" />
            <div className="skeleton h-11 w-full" />
            <span className="sr-only">بيتحمّل خيارات الصفوف…</span>
          </div>
        ) : loadError ? (
          <div className="empty-state">
            <p role="alert" className="text-sm font-semibold text-danger-700">
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => setAttempt((v) => v + 1)}
              className="btn-primary mt-2 px-6"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <>
            <div className="mb-5">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink-muted">
                <span>الخطوة {step + 3} من 5</span>
                <span>{STEP_TITLES[step]}</span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-valuenow={step + 3}
                aria-valuemin={1}
                aria-valuemax={5}
                aria-label="خطوات التأهيل"
              >
                <div
                  className="progress-fill"
                  style={{ width: `${((step + 3) / 5) * 100}%` }}
                />
              </div>
            </div>

            {step === 0 ? (
              <div className="space-y-4">
                <div>
                  <h2 className="text-2xl font-bold text-ink">الصف الدراسي</h2>
                  <p className="mt-1 text-sm leading-7 text-ink-muted">
                    على أساس صفك هنفتح لك كل موادك تلقائيًا جوه نظملي، من غير ما تختار
                    مواد بنفسك.
                  </p>
                </div>
                {needsProfileFields ? (
                  <>
                    <div>
                      <label htmlFor="ob-name" className="label">الاسم</label>
                      <input
                        id="ob-name"
                        className="input"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="ob-whatsapp" className="label">رقم الواتساب</label>
                      <input
                        id="ob-whatsapp"
                        type="tel"
                        dir="ltr"
                        autoComplete="tel"
                        className="input text-left"
                        placeholder="01012345678"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                      />
                    </div>
                  </>
                ) : null}
                <div>
                  <label htmlFor="ob-age" className="label">عمرك</label>
                  <input
                    id="ob-age"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={80}
                    dir="ltr"
                    className="input text-center font-bold"
                    placeholder="16"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="ob-stage" className="label">المرحلة</label>
                    <select
                      id="ob-stage"
                      className="input"
                      value={stageId}
                      onChange={(e) => {
                        setStageId(e.target.value);
                        setGradeId("");
                        setTrackId("");
                      }}
                      disabled={!systemId}
                    >
                      <option value="">اختر</option>
                      {stages.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-grade" className="label">الصف</label>
                    <select
                      id="ob-grade"
                      className="input"
                      value={gradeId}
                      onChange={(e) => {
                        setGradeId(e.target.value);
                        setTrackId("");
                      }}
                      disabled={!stageId}
                    >
                      <option value="">اختر</option>
                      {grades.map((g) => (
                        <option key={g.id} value={g.id}>{g.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            ) : null}

            {step === 1 ? (
              <div className="space-y-4">
                <div>
                  <h2 className="text-2xl font-bold text-ink">النظام والفصل</h2>
                  <p className="mt-1 text-sm leading-7 text-ink-muted">
                    {selectedGrade
                      ? `${systemName} · ${stageName} · ${selectedGrade.name}`
                      : "كمّل بيانات مسارك الدراسي."}
                  </p>
                </div>
                <div>
                  <label htmlFor="ob-system" className="label">النظام التعليمي</label>
                  <select
                    id="ob-system"
                    className="input"
                    value={systemId}
                    onChange={(e) => {
                      if (e.target.value === systemId) return;
                      setSystemId(e.target.value);
                      setStageId("");
                      setGradeId("");
                      setTrackId("");
                    }}
                  >
                    <option value="">اختر</option>
                    {egyptSystems.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <p className="field-hint">لو غيّرت النظام، اختار مرحلتك وصفك على النظام الجديد تحت.</p>
                </div>
                {!gradeId ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="ob-stage-2" className="label">المرحلة</label>
                      <select
                        id="ob-stage-2"
                        className="input"
                        value={stageId}
                        onChange={(e) => {
                          setStageId(e.target.value);
                          setGradeId("");
                          setTrackId("");
                        }}
                        disabled={!systemId}
                      >
                        <option value="">اختر</option>
                        {stages.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ob-grade-2" className="label">الصف</label>
                      <select
                        id="ob-grade-2"
                        className="input"
                        value={gradeId}
                        onChange={(e) => {
                          setGradeId(e.target.value);
                          setTrackId("");
                        }}
                        disabled={!stageId}
                      >
                        <option value="">اختر</option>
                        {grades.map((g) => (
                          <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : null}
                {gradeHasTracks ? (
                  <div>
                    <label htmlFor="ob-track" className="label">الشعبة</label>
                    <select
                      id="ob-track"
                      className="input"
                      value={trackId}
                      onChange={(e) => setTrackId(e.target.value)}
                    >
                      <option value="">اختر شعبتك</option>
                      {tracks.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <p className="alert-info">صفك مالوش شعب، فكل مواد الصف هتفتح لك على طول.</p>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="ob-term" className="label">الترم الحالي</label>
                    <select
                      id="ob-term"
                      className="input"
                      value={term}
                      onChange={(e) => setTerm(e.target.value)}
                    >
                      {TERMS.map((t) => (
                        <option key={t.code} value={t.code}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-language" className="label">لغة الدراسة</label>
                    <select
                      id="ob-language"
                      className="input"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>{l.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            ) : null}

            {step === 2 ? (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <h2 className="text-2xl font-bold text-ink">الجاهزية — راجع بياناتك وابدأ</h2>
                  <p className="mt-1 text-sm leading-7 text-ink-muted">
                    كل مواد صفك هتفتح تلقائيًا جوه المنصة بعد التأكيد.
                  </p>
                </div>
                <dl className="card divide-y divide-line">
                  {[
                    ["العمر", age],
                    ["النظام", systemName],
                    ["المرحلة", stageName],
                    ["الصف", selectedGrade?.name ?? ""],
                    ...(gradeHasTracks ? [["الشعبة", trackName]] : []),
                    ["الترم", termLabel],
                    ...(profileState?.email ? [["البريد المسجل", profileState.email]] : []),
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <dt className="text-sm font-semibold text-ink-muted">{label}</dt>
                      <dd className="text-sm font-extrabold text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="alert-warning items-start">
                  <TriangleAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <p className="text-sm font-bold leading-7">
                    تنبيه مهم: ادخل بيانات صفك صحيحة. بعد ما تضغط «ابدأ التعلم» مش هتقدر
                    تغيّر الصف أو النظام أو الشعبة أو الترم من حسابك، وموادك واختباراتك
                    هتتبني على البيانات دي. لو اكتشفت غلطة بعدين، هتحتاج تتواصل مع دعم
                    نظملي.
                  </p>
                </div>

                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-line bg-surface-muted px-4 py-3">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                    className="mt-1 h-5 w-5 shrink-0"
                  />
                  <span className="text-sm font-bold leading-7 text-ink">
                    أقرّ إن بيانات الصف والنظام والشعبة والترم اللي فوق صحيحة، وفاهم إنها
                    مش هتتغيّر من حسابي بعد التأكيد.
                  </span>
                </label>

                {error ? (
                  <p role="alert" className="alert-error">
                    <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                ) : null}

                <button
                  type="submit"
                  className="btn-primary min-h-12 w-full text-base"
                  disabled={submitting || !acknowledged}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      بيجهّز موادك…
                    </>
                  ) : (
                    "ابدأ التعلم"
                  )}
                </button>
              </form>
            ) : null}

            {step < 2 && error ? (
              <p role="alert" className="alert-error mt-4">
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            ) : null}

            <div className="mt-6 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep((s) => Math.max(s - 1, 0));
                }}
                disabled={step === 0 || submitting}
                className="btn-secondary px-4 disabled:invisible"
              >
                <ArrowRight size={16} aria-hidden="true" />
                السابق
              </button>
              {step < 2 ? (
                <button type="button" onClick={next} className="btn-primary px-6">
                  التالي
                  <ArrowLeft size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </AuthShell>
  );
}
