"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Loader2} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import VerifyEmailStep from "@/components/VerifyEmailStep";
import RegistrationClosedBanner from "@/components/RegistrationClosedBanner";

interface Subject {
  id: string;
  name: string;
  language: string;
}
interface System {
  id: string;
  country: string;
  name: string;
}
interface Stage {
  id: string;
  system_id: string;
  name: string;
}
interface Grade {
  id: string;
  stage_id: string;
  name: string;
  has_tracks: boolean;
}
interface Track {
  id: string;
  grade_id: string;
  name: string;
}
interface SubjectGrade {
  subject_id: string;
  grade_id: string;
  track_id: string | null;
}
interface Options {
  subjects: Subject[];
  subject_grades?: SubjectGrade[];
  systems: System[];
  stages: Stage[];
  grades: Grade[];
  tracks: Track[];
}

const LANGUAGES = [
  { code: "ar", label: "العربية", hint: "أدرس بالعربية" },
  { code: "en", label: "English", hint: "I study in English" },
  { code: "fr", label: "Français", hint: "J'étudie en français" },
  { code: "de", label: "Deutsch", hint: "Ich lerne auf Deutsch" },
] as const;

const COUNTRIES = [
  "مصر",
  "السعودية",
  "الإمارات",
  "الكويت",
  "قطر",
  "البحرين",
  "عُمان",
  "الأردن",
  "لبنان",
  "العراق",
  "سوريا",
  "فلسطين",
  "ليبيا",
  "تونس",
  "الجزائر",
  "المغرب",
  "السودان",
  "اليمن",
  "أخرى",
];

const STEP_TITLES = ["عمرك", "لغة الدراسة", "المرحلة والصف", "المادة", "بياناتك"];

const EMPTY_OPTIONS: Options = {
  subjects: [],
  subject_grades: [],
  systems: [],
  stages: [],
  grades: [],
  tracks: [],
};

const variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * -40 }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: dir * 40 }),
};


export default function StudentSignupPage() {
  const router = useRouter();

  const [options, setOptions] = useState<Options>(EMPTY_OPTIONS);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);

  const [age, setAge] = useState("");
  const [language, setLanguage] = useState<string>("");
  const [subjectId, setSubjectId] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [country, setCountry] = useState("مصر");
  const [password, setPassword] = useState("");
  const [systemId, setSystemId] = useState("");
  const [term, setTerm] = useState("full_year");
  const [stageId, setStageId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [trackId, setTrackId] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [attribution, setAttribution] = useState<{ ref?: string; source?: string; campaign?: string }>({});

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      setAttribution({
        ref: params.get("ref") ?? window.localStorage.getItem("nz_ref") ?? undefined,
        source: params.get("utm_source") ?? window.localStorage.getItem("nz_source") ?? undefined,
        campaign: params.get("utm_campaign") ?? window.localStorage.getItem("nz_campaign") ?? undefined,
      });
    } catch {
      // بلا إسناد — التسجيل بيكمل عادي.
    }
  }, []);
  const [done, setDone] = useState(false);
  const [registrationClosed, setRegistrationClosed] = useState(false);

  // الخيارات بتتحمل في الخلفية من أول ما الصفحة تفتح، والخطوات الأولى
  // (العمر/اللغة) مش محتاجاها أصلًا: الفورم بيظهر فورًا بدل شاشة
  // «بيتحمّل» مسدودة. إعادة محاولة تلقائية مرتين بمهلة ٦ ثوانٍ للمحاولة.
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingOptions(true);
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const response = await fetch("/api/student/options?public=1", {
            signal: AbortSignal.timeout(6000),
          });
          if (!response.ok) throw new Error("failed");
          const data = (await response.json()) as Options;
          if (!cancelled) {
            setOptions(data);
            setOptionsError(null);
            setLoadingOptions(false);
          }
          return;
        } catch {
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
            if (cancelled) return;
          }
        }
      }
      if (!cancelled) {
        setOptionsError("مقدرناش نحمّل الخيارات. الخادم مشغول دلوقتي.");
        setLoadingOptions(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [optionsAttempt]);

  // مواد الطالب = مواد صفه (وشعبته) من subject_grades، ومفلترة بلغة الدراسة.
  // لو الصف مش متحدد (طالب برّه مصر) بترجع مواد اللغة كلها زي الأول.
  const subjectsForLanguage = useMemo(() => {
    // العربي والإنجليزي إلزاميين لكل طالب ثانوي عام، بغض النظر عن شعبيته أو
    // لغة دراسته. الفلتر اللي تحت بيشيل الإنجليزي من طالب «أدرس بالعربي»
    // (لغتها مسجّلة en)، فالاستثناء هنا مقصور على المادتين دول وبس - مش على
    // كل مادة لغوية، عشان طالب الفرنساوي مايتعرضش عليه الألماني والإيطالي.
    const ALWAYS = new Set(["اللغة العربية", "اللغة الإنجليزية", "English"]);
    const byLanguage = options.subjects.filter((s) => s.language === language || ALWAYS.has(s.name));
    const links = options.subject_grades ?? [];
    if (!gradeId || links.length === 0) return byLanguage;
    const gradeHasTracks = options.grades.find((g) => g.id === gradeId)?.has_tracks ?? false;
    const allowed = new Set(
      links
        .filter((row) => row.grade_id === gradeId)
        .filter((row) => (gradeHasTracks ? row.track_id === trackId : row.track_id === null))
        .map((row) => row.subject_id)
    );
    return byLanguage.filter((s) => allowed.has(s.id));
  }, [options.subjects, options.subject_grades, options.grades, language, gradeId, trackId]);

  const egyptSystems = useMemo(
    () => options.systems.filter((s) => s.country === "مصر"),
    [options.systems]
  );
  const egyptSystem = egyptSystems.find((s) => s.id === systemId) ?? egyptSystems[0] ?? null;
  const showEducation = country === "مصر" && egyptSystem !== null;
  const stages = useMemo(
    () => options.stages.filter((s) => s.system_id === egyptSystem?.id),
    [options.stages, egyptSystem]
  );
  const grades = useMemo(
    () => options.grades.filter((g) => g.stage_id === stageId),
    [options.grades, stageId]
  );
  const selectedGrade = grades.find((g) => g.id === gradeId) ?? null;
  const tracks = useMemo(
    () => options.tracks.filter((t) => t.grade_id === gradeId),
    [options.tracks, gradeId]
  );

  function go(next: number) {
    setDirection(next > step ? 1 : -1);
    setError(null);
    setStep(next);
  }

  function validateStep(): string | null {
    if (step === 0) {
      const n = Number(age);
      if (!Number.isInteger(n) || n < 5 || n > 80) return "اكتب سنك بين 5 و80.";
    }
    if (step === 1 && !language) return "اختار لغة الدراسة.";
    if (step === 2 && loadingOptions) return "الخيارات لسه بتتحمّل، ثانية واحدة.";
    if (step === 2 && optionsError) return "الخيارات ما اتحمّلتش. اضغط إعادة المحاولة.";
    if (step === 2) {
      if (showEducation) {
        if (!stageId) return "اختار المرحلة الدراسية.";
        if (!gradeId) return "اختار الصف.";
        if (selectedGrade?.has_tracks && !trackId) return "اختار الشعبة.";
      }
    }
    if (step === 3 && !subjectId) return "اختار المادة.";
    return null;
  }

  function next() {
    const problem = validateStep();
    if (problem) {
      setError(problem);
      return;
    }
    go(step + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    if (fullName.trim().length < 2) return setError("اكتب اسمك.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("الإيميل مش مظبوط.");
    if (whatsapp.replace(/[^\d]/g, "").length < 8) return setError("رقم الواتساب مش مظبوط.");
    if (!country) return setError("اختار الدولة.");
    if (password.length < 8) return setError("كلمة السر 8 حروف على الأقل.");
    if (showEducation) {
      if (!stageId) return setError("اختار المرحلة الدراسية.");
      if (!gradeId) return setError("اختار الصف.");
      if (selectedGrade?.has_tracks && !trackId) return setError("اختار الشعبة.");
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/student/signup", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          age: Number(age),
          study_language: language,
          subject_id: subjectId,
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          whatsapp: whatsapp.trim(),
          country,
          system_id: showEducation ? egyptSystem?.id ?? null : null,
          current_term: term,
          stage_id: showEducation ? stageId || null : null,
          grade_id: showEducation ? gradeId || null : null,
          track_id: showEducation ? trackId || null : null,
          referral_code: attribution.ref || undefined,
          acquisition_source: attribution.source || undefined,
          utm_campaign: attribution.campaign || undefined,
        }),
      });

      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        needs_verification?: boolean;
        verify_token?: string;
      };

      if (!response.ok) {
        setError(result.error ?? "مقدرناش نعمل الحساب. جرّب تاني.");
        setSubmitting(false);
        return;
      }

      // الحساب اتعمل بس لسه محتاج كود التأكيد على البريد.
      if (result.needs_verification && result.verify_token) {
        setVerifyToken(result.verify_token);
        setSubmitting(false);
        return;
      }

      try {
        const supabase = createClient();
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (signInError) throw signInError;
      } catch {
        setError("حسابك اتعمل، بس محتاج تدخل من صفحة الدخول مرة واحدة.");
        setSubmitting(false);
        return;
      }
      setDone(true);
      setSubmitting(false);
      // من غير ما نعدّي على صفحة الدخول: الحساب الجديد بيدخل لوحته على طول.
      router.replace("/student");
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setSubmitting(false);
    }
  }

  const progress = ((step + 1) / STEP_TITLES.length) * 100;

  return (
    <main className="relative mx-auto flex min-h-[calc(100vh-10rem)] w-full max-w-lg flex-col justify-center px-4 py-10">
      <Link href="/" className="mb-6 flex min-h-11 items-center justify-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-[0.625rem] bg-sky-600 text-white">
          <BrandMark className="h-[20px] w-[20px]" />
        </span>
        <BrandLockup />
      </Link>

      <div className="card overflow-hidden p-5 sm:p-7">
        {done ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="py-6 text-center"
            role="status"
          >
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 18 }}
              className="tile mx-auto !size-14 bg-success-50 text-success-700"
            >
              <CheckCircle2 size={28} aria-hidden="true" />
            </motion.span>
            <h1 className="mt-4 text-xl font-bold text-ink">أهلًا بيك يا {fullName.split(" ")[0]}!</h1>
            <p className="mt-2 text-sm text-ink-soft">حسابك جاهز. يلا نبدأ أول كويز.</p>
            <button
              type="button"
              onClick={() => router.replace("/student")}
              className="btn-primary mt-6 px-8"
            >
              ادخل لوحتك
            </button>
          </motion.div>
        ) : verifyToken ? (
          <VerifyEmailStep
            email={email.trim().toLowerCase()}
            token={verifyToken}
            password={password}
            next="/student"
            buttonClassName="btn-primary"
          />
        ) : step >= 2 && loadingOptions ? (
          <div className="space-y-4 py-6" aria-busy="true" aria-live="polite">
            <div className="skeleton h-7 w-1/2" />
            <div className="skeleton h-11 w-full" />
            <div className="skeleton h-11 w-full" />
            <span className="sr-only">بيتحمّل الخيارات…</span>
          </div>
        ) : step >= 2 && optionsError ? (
          <div className="empty-state">
            <p role="alert" className="text-sm font-semibold text-danger-700">
              {optionsError}
            </p>
            <p className="text-sm leading-7">جرّب تاني، ولو المشكلة فضلت موجودة كلّم المنصة.</p>
            <button
              type="button"
              onClick={() => setOptionsAttempt((value) => value + 1)}
              className="btn-primary mt-2 px-6"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <>
            <div className="mb-5">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink-muted">
                <span>
                  الخطوة {step + 1} من {STEP_TITLES.length}
                </span>
                <span>{STEP_TITLES[step]}</span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-valuenow={step + 1}
                aria-valuemin={1}
                aria-valuemax={STEP_TITLES.length}
                aria-label="خطوات إنشاء الحساب"
              >
                <motion.div
                  className="progress-fill"
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 0.35 }}
                />
              </div>
            </div>

            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={step}
                custom={direction}
                variants={variants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.25 }}
              >
                {step === 0 ? (
                  <div>
                    <h1 className="text-2xl font-bold text-ink">كم عمرك؟</h1>
                    <p className="mt-1 text-sm text-ink-muted">بنستخدمه عشان نختار مستوى الأسئلة اللي يناسبك.</p>
                    <label htmlFor="age" className="sr-only">
                      العمر
                    </label>
                    <input
                      id="age"
                      type="number"
                      inputMode="numeric"
                      min={5}
                      max={80}
                      dir="ltr"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          next();
                        }
                      }}
                      className="input mt-5 text-center text-3xl font-bold"
                      placeholder="15"
                      autoFocus
                    />
                  </div>
                ) : null}

                {step === 1 ? (
                  <div>
                    <h1 className="text-2xl font-bold text-ink">بأي لغة تدرس؟</h1>
                    <p className="mt-1 text-sm text-ink-muted">المواد هتظهر باللغة دي.</p>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      {LANGUAGES.map((lang) => (
                        <motion.button
                          key={lang.code}
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => {
                            setLanguage(lang.code);
                            setSubjectId("");
                          }}
                          aria-pressed={language === lang.code}
                          data-state={language === lang.code ? "selected" : undefined}
                          className="option min-h-16 flex-col items-start justify-center gap-0.5 p-4"
                        >
                          <span className="block text-lg font-bold text-ink">{lang.label}</span>
                          <span className="block text-xs text-ink-muted">{lang.hint}</span>
                        </motion.button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {step === 2 ? (
                  <div>
                    <h1 className="text-2xl font-bold text-ink">المرحلة والصف</h1>
                    <p className="mt-1 text-sm text-ink-muted">
                      على أساسها بنعرض لك مواد صفك، والمواد اللي مش من صفك مش هتظهر.
                    </p>
                    {showEducation ? (<>
                      <div className="mt-5 grid gap-4 sm:grid-cols-2">
                        <div><label htmlFor="system" className="label">النظام التعليمي</label>
                        <select id="system" className="input" value={egyptSystem?.id ?? ""} onChange={(e)=>{setSystemId(e.target.value);setStageId("");setGradeId("");setTrackId("");}} disabled={submitting}>
                          {egyptSystems.map((s)=>(<option key={s.id} value={s.id}>{s.name}</option>))}
                        </select></div>
                        <div><label htmlFor="term" className="label">الترم الحالي</label>
                        <select id="term" className="input" value={term} onChange={(e)=>setTerm(e.target.value)} disabled={submitting}>
                          <option value="term1">الفصل الدراسي الأول</option><option value="term2">الفصل الدراسي الثاني</option><option value="full_year">العام كاملًا</option>
                        </select></div>
                      </div>
                      <div className="mt-5 grid gap-4 sm:grid-cols-3">
                        <div>
                          <label htmlFor="stage" className="label">
                            المرحلة
                          </label>
                          <select
                            id="stage"
                            className="input"
                            value={stageId}
                            onChange={(e) => {
                              setStageId(e.target.value);
                              setGradeId("");
                              setTrackId("");
                            }}
                            disabled={submitting}
                          >
                            <option value="">اختر</option>
                            {stages.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="grade" className="label">
                            الصف
                          </label>
                          <select
                            id="grade"
                            className="input"
                            value={gradeId}
                            onChange={(e) => {
                              setGradeId(e.target.value);
                              setTrackId("");
                            }}
                            disabled={submitting || !stageId}
                          >
                            <option value="">اختر</option>
                            {grades.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        {selectedGrade?.has_tracks ? (
                          <div>
                            <label htmlFor="track" className="label">
                              الشعبة
                            </label>
                            <select
                              id="track"
                              className="input"
                              value={trackId}
                              onChange={(e) => setTrackId(e.target.value)}
                              disabled={submitting}
                            >
                              <option value="">اختر</option>
                              {tracks.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}
                      </div></>
                    ) : null}
                  </div>
                ) : null}

                {step === 3 ? (
                  <div>
                    <h1 className="text-2xl font-bold text-ink">اختار المادة</h1>
                    <p className="mt-1 text-sm text-ink-muted">هنجهز كويزات في المادة دي.</p>
                    {subjectsForLanguage.length === 0 ? (
                      <div className="empty-state mt-5">
                        <p className="text-sm font-semibold text-ink">مفيش مواد متاحة باللغة دي دلوقتي</p>
                        <p className="text-sm leading-7">ارجع واختار لغة تانية.</p>
                      </div>
                    ) : (
                      <div className="mt-5 grid grid-cols-2 gap-3">
                        {subjectsForLanguage.map((subject, index) => (
                          <motion.button
                            key={subject.id}
                            type="button"
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: index * 0.04 }}
                            whileTap={{ scale: 0.97 }}
                            onClick={() => setSubjectId(subject.id)}
                            aria-pressed={subjectId === subject.id}
                            data-state={subjectId === subject.id ? "selected" : undefined}
                            className="option min-h-14 items-center justify-center px-3 text-center text-sm font-bold"
                          >
                            {subject.name}
                          </motion.button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {step === 4 ? (
                  <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                    <RegistrationClosedBanner closed={registrationClosed} onClosedChange={setRegistrationClosed} />
                    <div>
                      <h1 className="text-2xl font-bold text-ink">بياناتك</h1>
                      <p className="mt-1 text-sm text-ink-muted">آخر خطوة وتبدأ.</p>
                    </div>

                    <div>
                      <label htmlFor="full-name" className="label">
                        الاسم
                      </label>
                      <input
                        id="full-name"
                        className="input"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        disabled={submitting}
                      />
                    </div>

                    <div>
                      <label htmlFor="student-email" className="label">
                        الإيميل
                      </label>
                      <input
                        id="student-email"
                        type="email"
                        dir="ltr"
                        autoComplete="email"
                        className="input text-left"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        disabled={submitting}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="student-whatsapp" className="label">
                          رقم الواتساب
                        </label>
                        <input
                          id="student-whatsapp"
                          type="tel"
                          dir="ltr"
                          autoComplete="tel"
                          className="input text-left"
                          placeholder="01012345678"
                          value={whatsapp}
                          onChange={(e) => setWhatsapp(e.target.value)}
                          disabled={submitting}
                        />
                      </div>
                      <div>
                        <label htmlFor="student-country" className="label">
                          الدولة
                        </label>
                        <select
                          id="student-country"
                          className="input"
                          value={country}
                          onChange={(e) => {
                            setCountry(e.target.value);
                            setStageId("");
                            setGradeId("");
                            setTrackId("");
                          }}
                          disabled={submitting}
                        >
                          {COUNTRIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="student-password" className="label">
                        كلمة السر
                      </label>
                      <input
                        id="student-password"
                        type="password"
                        dir="ltr"
                        autoComplete="new-password"
                        className="input text-left"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        disabled={submitting}
                      />
                      <p className="mt-1 text-xs text-ink-muted">8 حروف على الأقل.</p>
                    </div>

                    {error ? <ErrorBox message={error} /> : null}

                    <button type="submit" className="btn-primary w-full" disabled={submitting || registrationClosed}>
                      {submitting ? (
                        <>
                          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                          بيعمل الحساب...
                        </>
                      ) : (
                        "اعمل الحساب"
                      )}
                    </button>
                  </form>
                ) : null}
              </motion.div>
            </AnimatePresence>

            {step < 4 && error ? (
              <div className="mt-4">
                <ErrorBox message={error} />
              </div>
            ) : null}

            <div className="mt-6 flex items-center justify-between">
              <button
                type="button"
                onClick={() => go(step - 1)}
                disabled={step === 0 || step === 4 || submitting}
                className="btn-secondary px-4 disabled:invisible"
              >
                <ArrowRight size={16} aria-hidden="true" />
                السابق
              </button>
              {step < 4 ? (
                <button type="button" onClick={next} className="btn-primary px-6">
                  التالي
                  <ArrowLeft size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>

      {!done ? (
        <p className="mt-5 text-center text-sm text-ink-muted">
          لديك حساب؟{" "}
          <Link href="/student/login" className="link-quiet tap">
            تسجيل الدخول
          </Link>
          {" · "}<Link href="/?explore=1" className="link-quiet tap">تعرّف على المنصة</Link>
          {" · "}<Link href="/terms" className="link-quiet tap">الشروط</Link>
          {" · "}<Link href="/privacy" className="link-quiet tap">الخصوصية</Link>
        </p>
      ) : null}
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
