"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AuthShell, { DemoIcon, subjectDef } from "@/components/AuthShell";
import { createClient } from "@/lib/supabase/client";
import { DemoSpinner } from "@/components/DemoIcon";
import { BRAND_TOKENS } from "@/config/palette";
import {
  SECOND_LANGUAGES,
  isSecondLanguageSubjectName,
  secondLanguageSubjectName,
  type SecondLanguageCode,
} from "@/lib/second-language-core";

/**
 * تأهيل الطالب — خطوات الديمو 3/4/5 حرفيًا:
 * الصف الدراسي (بطاقات + تحذير قفل) ← النظام والفصل (بطاقتا
 * نظام + شيبس شعبة + ترم) ← الجاهزية (ملخص + مواد مفتوحة +
 * تحذير وإقرار + «ابدأ التعلم»). بلا خطوة اختيار مواد.
 * الحقول الحقيقية الزائدة عن خطوة إنشاء الحساب (واتساب/دولة/
 * عمر/لغة دراسة) بتتاخد هنا في خطوة الصف بلغة الديمو نفسها،
 * والملف بيتنشأ/يستكمل خادميًا في /api/student/profile.
 * نظام البكالوريا لو لسه مش موجود في البيانات (هجرة 055) بيظهر
 * ببطاقته نفسها معطّلًا بحالة صادقة، مش محذوف.
 */

interface System { id: string; country: string; name: string }
interface Stage { id: string; system_id: string; name: string }
interface Grade { id: string; stage_id: string; name: string; has_tracks: boolean }
interface Track { id: string; grade_id: string; name: string }
interface Subject { id: string; name: string; language: string }
interface SubjectGrade { subject_id: string; grade_id: string; track_id: string | null }
interface Options {
  systems: System[];
  stages: Stage[];
  grades: Grade[];
  tracks: Track[];
  subjects?: Subject[];
  subject_grades?: SubjectGrade[];
}
interface ProfileState {
  email: string | null;
  exists: boolean;
  complete: boolean;
  second_language?: string | null;
  needs_second_language?: boolean;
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

const COUNTRIES = [
  "مصر", "السعودية", "الإمارات", "الكويت", "قطر", "البحرين", "عُمان",
  "الأردن", "لبنان", "العراق", "سوريا", "فلسطين", "ليبيا", "تونس",
  "الجزائر", "المغرب", "السودان", "اليمن", "أخرى",
];

const GRADE_CARDS = [
  { level: 1, icon: "book", title: "أولى ثانوي", sub: "بداية الرحلة", color: BRAND_TOKENS.amber },
  { level: 2, icon: "flask", title: "تانية ثانوي", sub: "بناء الأساس", color: BRAND_TOKENS.violet },
  { level: 3, icon: "grad", title: "تالتة ثانوي", sub: "سنة الحسم", color: BRAND_TOKENS.blue },
] as const;

const GRADE_WORDS: Record<number, string[]> = {
  1: ["الأول", "أولى"],
  2: ["الثاني", "تانية"],
  3: ["الثالث", "تالتة"],
};

const LANGUAGE_NATIVE: Record<SecondLanguageCode, string> = {
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  es: "Español",
  zh: "中文",
};

const STAR_POINTS =
  "0,-1 0.224,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.224,-0.309";

/**
 * علم مرسوم SVG بألوان العلم الحقيقية — إيموجي الأعلام ما بتظهرش
 * على ويندوز، فالرسم بيضمن نفس الشكل على كل جهاز بلا أي أصول خارجية.
 */
function LanguageFlag({ code }: { code: SecondLanguageCode }) {
  return (
    <span className="flag" aria-hidden="true">
      <svg viewBox="0 0 60 40" focusable="false">
        {code === "fr" ? (
          <>
            <rect width="20" height="40" fill="#0055a4" />
            <rect x="20" width="20" height="40" fill="#ffffff" />
            <rect x="40" width="20" height="40" fill="#ef4135" />
          </>
        ) : code === "de" ? (
          <>
            <rect width="60" height="13.34" fill="#000000" />
            <rect y="13.33" width="60" height="13.34" fill="#dd0000" />
            <rect y="26.66" width="60" height="13.34" fill="#ffcc00" />
          </>
        ) : code === "it" ? (
          <>
            <rect width="20" height="40" fill="#009246" />
            <rect x="20" width="20" height="40" fill="#ffffff" />
            <rect x="40" width="20" height="40" fill="#ce2b37" />
          </>
        ) : code === "es" ? (
          <>
            <rect width="60" height="40" fill="#aa151b" />
            <rect y="10" width="60" height="20" fill="#f1bf00" />
            <rect x="13" y="15" width="8" height="10" rx="1.5" fill="#aa151b" />
            <rect x="15.5" y="17.5" width="3" height="5" fill="#f1bf00" />
          </>
        ) : (
          <>
            <rect width="60" height="40" fill="#de2910" />
            <g fill="#ffde00">
              <polygon points={STAR_POINTS} transform="translate(11 10) scale(6)" />
              <polygon points={STAR_POINTS} transform="translate(22 4) scale(2)" />
              <polygon points={STAR_POINTS} transform="translate(26 8) scale(2)" />
              <polygon points={STAR_POINTS} transform="translate(26 14) scale(2)" />
              <polygon points={STAR_POINTS} transform="translate(22 18) scale(2)" />
            </g>
          </>
        )}
      </svg>
    </span>
  );
}

function gradeLevel(name: string): number | null {
  for (const [level, words] of Object.entries(GRADE_WORDS)) {
    if (words.some((w) => name.includes(w))) return Number(level);
  }
  return null;
}

export default function StudentOnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0); // 0 صف، 1 نظام، 2 لغة ثانية، 3 جاهزية
  const [languageOnly, setLanguageOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [profileState, setProfileState] = useState<ProfileState | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [country, setCountry] = useState("مصر");
  const [language, setLanguage] = useState("ar");
  const [level, setLevel] = useState<number>(3);
  const [systemKind, setSystemKind] = useState<"general" | "bacc">("general");
  const [trackId, setTrackId] = useState("");
  const [term, setTerm] = useState("term1");
  const [secondLanguage, setSecondLanguage] = useState<SecondLanguageCode | "">("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
        if (profileData.complete && !profileData.needs_second_language) {
          router.replace("/student");
          return;
        }
        // طالب حالي مكتمل وبلا لغة ثانية: خطوة اللغة بس، من غير ما
        // يعيد التأهيل أو جلسته تتكسر.
        if (profileData.complete && profileData.needs_second_language) {
          setLanguageOnly(true);
          setStep(2);
        }
        setOptions(optionsData);
        setProfileState(profileData);
        if (profileData.profile) {
          setFullName(profileData.profile.full_name);
          setAge(String(profileData.profile.age));
          setLanguage(profileData.profile.study_language || "ar");
          setWhatsapp(profileData.profile.whatsapp);
          setCountry(profileData.profile.country || "مصر");
        } else {
          const supabase = createClient();
          const {
            data: { user },
          } = await supabase.auth.getUser();
          const metaName =
            typeof user?.user_metadata?.name === "string"
              ? user.user_metadata.name
              : typeof user?.user_metadata?.full_name === "string"
                ? user.user_metadata.full_name
                : "";
          if (alive && metaName) setFullName(metaName);
        }
        setTerm(
          profileData.current_term === "term2"
            ? "term2"
            : profileData.current_term === "full_year"
              ? "full_year"
              : "term1"
        );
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
  const generalSystem =
    egyptSystems.find((s) => !s.name.includes("بكالوريا")) ?? egyptSystems[0] ?? null;
  const baccSystem = egyptSystems.find((s) => s.name.includes("بكالوريا")) ?? null;
  const system = systemKind === "bacc" ? baccSystem : generalSystem;

  const secondaryStage = useMemo(() => {
    if (!options || !system) return null;
    const stages = options.stages.filter((s) => s.system_id === system.id);
    return stages.find((s) => s.name.includes("ثانوي")) ?? stages[stages.length - 1] ?? null;
  }, [options, system]);

  const grade = useMemo(() => {
    if (!options || !secondaryStage) return null;
    return (
      options.grades.find(
        (g) => g.stage_id === secondaryStage.id && gradeLevel(g.name) === level
      ) ?? null
    );
  }, [options, secondaryStage, level]);

  const tracks = useMemo(
    () => (options?.tracks ?? []).filter((t) => t.grade_id === grade?.id),
    [options, grade]
  );
  const gradeHasTracks = Boolean(grade?.has_tracks || tracks.length > 0);
  const selectedTrack = tracks.find((t) => t.id === trackId) ?? null;
  const needsProfileFields = profileState !== null && !profileState.exists;

  const openSubjects = useMemo(() => {
    if (!options?.subjects || !options.subject_grades || !grade) return [];
    const alwaysAllowed = new Set(["اللغة العربية", "اللغة الإنجليزية", "English"]);
    const ids = new Set(
      options.subject_grades
        .filter(
          (row) =>
            row.grade_id === grade.id &&
            (row.track_id === null || row.track_id === (selectedTrack?.id ?? null))
        )
        .map((row) => row.subject_id)
    );
    const chosenSubject = secondLanguageSubjectName(secondLanguage || null);
    const names = options.subjects
      .filter(
        (s) => ids.has(s.id) && (s.language === language || alwaysAllowed.has(s.name))
      )
      .map((s) => s.name)
      // مواد اللغات الثانية غير لغته ما بتظهرش؛ وبلا اختيار لسه
      // ما بتظهرش أي واحدة لحد ما يختار في خطوتها.
      .filter((name) => !isSecondLanguageSubjectName(name) || name === chosenSubject);
    if (chosenSubject && !names.includes(chosenSubject)) names.push(chosenSubject);
    return names;
  }, [options, grade, selectedTrack, language, secondLanguage]);

  function validateStep(): string | null {
    if (step === 0) {
      if (!grade && !loading) return "اختار الصف الدراسي.";
      if (needsProfileFields) {
        if (fullName.trim().length < 2) return "اكتب اسمك.";
        if (whatsapp.replace(/[^\d]/g, "").length < 8)
          return "رقم الواتساب مش مظبوط.";
        const n = Number(age);
        if (!Number.isInteger(n) || n < 5 || n > 80) return "اكتب عمرك بين 5 و80.";
      }
    }
    if (step === 1) {
      if (!system) return "اختار النظام التعليمي.";
      if (!grade) return "اختار صفك على النظام ده.";
      if (gradeHasTracks && !selectedTrack) return "اختار الشعبة.";
    }
    if (step === 2 && !secondLanguage) return "اختار لغتك الثانية.";
    return null;
  }

  function next() {
    const problem = validateStep();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setStep((s) => Math.min(s + 1, 3));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (languageOnly) {
      if (!secondLanguage) {
        setError("اختار لغتك الثانية.");
        return;
      }
      if (!acknowledged) {
        setError("لازم تقرّ إن لغتك الثانية صحيحة قبل التأكيد.");
        return;
      }
      setSubmitting(true);
      setError(null);
      try {
        const response = await fetch("/api/student/second-language", {
          method: "POST",
          signal: AbortSignal.timeout(20_000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            second_language: secondLanguage,
            acknowledged: true,
          }),
        });
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) {
          setError(body.error ?? "مقدرناش نحفظ لغتك الثانية. جرّب تاني.");
          setSubmitting(false);
          return;
        }
        router.replace("/student");
        router.refresh();
      } catch {
        setError("مفيش اتصال. جرّب تاني.");
        setSubmitting(false);
      }
      return;
    }
    if (!grade) return;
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
          age: Number(age) || undefined,
          study_language: language,
          ...(needsProfileFields
            ? {
                full_name: fullName.trim(),
                whatsapp: whatsapp.trim(),
                country,
              }
            : {}),
          system_id: system?.id ?? null,
          stage_id: secondaryStage?.id ?? null,
          grade_id: grade.id,
          track_id: gradeHasTracks ? trackId : null,
          current_term: term,
          second_language: secondLanguage,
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

  const gradeTitle = GRADE_CARDS.find((c) => c.level === level)?.title ?? "";
  const firstName = fullName.trim().split(/\s+/)[0] || "بطل";
  const bubbles = [
    "اختر صفك، وكل موادك هتتفتح لوحدها جوه المنصة — من غير ما تختار مادة مادة.",
    "كده قربنا نخلص! حدد نظامك وشعبتك وهنجهز لك كل حاجة على مقاسك.",
    "لغتك الثانية هي اللي هتظهر لك في موادك — اختارها صح من الأول.",
    "دي لحظة الانطلاق! اضغط «ابدأ التعلم» وخلينا نبدأ أول خطوة في الرحلة",
  ];

  return (
    <AuthShell
      audience="student"
      step={step + 2}
      previewName={fullName}
      previewSubjects={openSubjects.length ? openSubjects : undefined}
      bubble={bubbles[step]}
    >
      {loading ? (
        <div aria-busy="true" aria-live="polite" style={{ padding: "2rem 0", textAlign: "center" }}>
          <DemoSpinner size={28} />
          <p className="small muted" style={{ marginTop: ".7rem" }}>
            بيتحمّل خيارات الصفوف…
          </p>
        </div>
      ) : loadError ? (
        <div style={{ textAlign: "center", padding: "1rem 0" }}>
          <p role="alert" className="warn-strip">
            {loadError}
          </p>
          <div className="ob-nav">
            <button type="button" className="btn" onClick={() => setAttempt((v) => v + 1)}>
              إعادة المحاولة
            </button>
          </div>
        </div>
      ) : step === 0 ? (
        <>
          <h1>
            الصف الدراسي <DemoIcon name="book" />
          </h1>
          <p className="sub">هنظبط المنصة كلها على صفك — المواد والأسئلة والخطة.</p>
          <p className="warn-strip profile-warn" role="alert">
            <DemoIcon name="lock" /> <b>تنبيه مهم:</b> ادخل معلومات صفك صحيحة من
            الأول، لأنها هي اللي بتحدد موادك ومنهجك وأسئلتك. بعد ما تأكدها في الخطوة
            الأخيرة <b>ممنوع تغيّرها من حسابك</b>.
          </p>
          <div className="choice-grid c3" style={{ marginTop: "1rem" }}>
            {GRADE_CARDS.map((c) => (
              <button
                key={c.level}
                type="button"
                className={`choice${level === c.level ? " on" : ""}`}
                aria-pressed={level === c.level}
                onClick={() => {
                  setLevel(c.level);
                  setTrackId("");
                }}
              >
                <span className="ic" style={{ background: c.color }}>
                  <DemoIcon name={c.icon} />
                </span>
                <span>
                  <b>{c.title}</b>
                  <span>{c.sub}</span>
                </span>
                <span className="radio">
                  {level === c.level ? <DemoIcon name="check" /> : null}
                </span>
              </button>
            ))}
          </div>

          {needsProfileFields ? (
            <>
              <span className="lbl">بياناتك الأساسية</span>
              <div className="field">
                <label htmlFor="ob-name">الاسم بالكامل</label>
                <input
                  id="ob-name"
                  autoComplete="name"
                  placeholder="مثال: أحمد محمود سامي"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="frow">
                <div className="field">
                  <label htmlFor="ob-whatsapp">رقم الواتساب</label>
                  <input
                    id="ob-whatsapp"
                    type="tel"
                    dir="ltr"
                    style={{ textAlign: "left" }}
                    autoComplete="tel"
                    placeholder="01012345678"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ob-country">الدولة</label>
                  <select
                    id="ob-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="frow">
                <div className="field">
                  <label htmlFor="ob-age">عمرك</label>
                  <input
                    id="ob-age"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={80}
                    dir="ltr"
                    style={{ textAlign: "center", fontWeight: 700 }}
                    placeholder="16"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ob-language">لغة الدراسة</label>
                  <select
                    id="ob-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          ) : null}

          {error ? (
            <p role="alert" className="warn-strip">
              {error}
            </p>
          ) : null}
          <div className="ob-nav">
            <button type="button" className="btn" onClick={next}>
              التالي ←
            </button>
          </div>
        </>
      ) : step === 2 ? (
        <form onSubmit={languageOnly ? handleSubmit : (e) => { e.preventDefault(); next(); }} noValidate>
          <h1>
            لغتك الثانية <DemoIcon name="book" />
          </h1>
          <p className="sub">
            {languageOnly
              ? "أهلًا بيك تاني! حدّد لغتك الثانية عشان موادك تظهر لك مظبوطة — دي خطوة واحدة وحسابك زي ما هو."
              : "اختار اللغة الثانية اللي بتدرسها، وهي بس اللي هتظهر لك في موادك واختباراتك."}
          </p>
          <p className="warn-strip profile-warn" role="alert">
            <DemoIcon name="lock" /> <b>راجع كويس:</b> لغتك الثانية بتتسجل مع
            بيانات صفك، وبعد التأكيد <b>مش هتقدر تغيّرها من حساب الطالب</b>.
          </p>
          <span className="lbl">اللغة الثانية</span>
          <div className="lang-flags" role="group" aria-label="اللغة الثانية">
            {SECOND_LANGUAGES.map((item) => (
              <button
                key={item.code}
                type="button"
                className={`choice lang-flag${secondLanguage === item.code ? " on" : ""}`}
                aria-pressed={secondLanguage === item.code}
                onClick={() => setSecondLanguage(item.code)}
              >
                <LanguageFlag code={item.code} />
                <b>{item.label}</b>
                <span className="lang-native" dir="auto">
                  {LANGUAGE_NATIVE[item.code]}
                </span>
                <span className="radio" aria-hidden="true">
                  {secondLanguage === item.code ? <DemoIcon name="check" /> : null}
                </span>
              </button>
            ))}
          </div>
          {languageOnly ? (
            <div className="profile-lock-warn" role="alert" style={{ marginTop: "1rem" }}>
              <button
                type="button"
                className={`profile-ack${acknowledged ? " on" : ""}`}
                aria-pressed={acknowledged}
                onClick={() => setAcknowledged((v) => !v)}
              >
                <span className="ack-box">
                  {acknowledged ? <DemoIcon name="check" /> : null}
                </span>
                <span>
                  أقرّ إن لغتي الثانية صحيحة، وفاهم إني مش هقدر أغيّرها بعد التأكيد.
                </span>
              </button>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="warn-strip">
              {error}
            </p>
          ) : null}
          <div className="ob-nav">
            {!languageOnly ? (
              <button
                type="button"
                className="back-btn"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
              >
                → رجوع
              </button>
            ) : null}
            <button
              type="submit"
              className="btn"
              disabled={submitting || !secondLanguage || (languageOnly && !acknowledged)}
            >
              {submitting ? (
                <>
                  <DemoSpinner size={16} />
                  بيحفظ…
                </>
              ) : languageOnly ? (
                "تأكيد لغتي الثانية"
              ) : (
                "التالي ←"
              )}
            </button>
          </div>
        </form>
      ) : step === 1 ? (
        <>
          <h1>
            النظام والفصل <DemoIcon name="map" />
          </h1>
          <p className="sub">عشان نعرض لك منهجك بالظبط، من غير أي خلط بين المناهج.</p>
          <p className="warn-strip profile-warn" role="alert">
            <DemoIcon name="lock" /> <b>راجع كويس قبل ما تكمّل:</b> النظام والشعبة
            والسنة والترم بيحددوا منهجك وموادك، وبعد التأكيد النهائي{" "}
            <b>مش هتقدر تغيّرهم من حساب الطالب</b>.
          </p>
          <span className="lbl">نظام الدراسة</span>
          <div className="choice-grid c2">
            <button
              type="button"
              className={`choice${systemKind === "general" ? " on" : ""}`}
              aria-pressed={systemKind === "general"}
              onClick={() => {
                setSystemKind("general");
                setTrackId("");
              }}
            >
              <span className="ic">
                <DemoIcon name="landmark" />
              </span>
              <b>ثانوية عامة</b>
              <span>النظام العام</span>
            </button>
            <button
              type="button"
              className={`choice${systemKind === "bacc" ? " on" : ""}`}
              aria-pressed={systemKind === "bacc"}
              disabled={!baccSystem}
              title={!baccSystem ? "نظام البكالوريا لسه بيجهز على المنصة" : undefined}
              onClick={() => {
                setSystemKind("bacc");
                setTrackId("");
              }}
            >
              <span className="ic">
                <DemoIcon name="grad" />
              </span>
              <b>بكالوريا مصرية</b>
              <span>{baccSystem ? "النظام الجديد" : "النظام الجديد — بيجهز قريبًا"}</span>
            </button>
          </div>

          {gradeHasTracks ? (
            <>
              <span className="lbl">الشعبة / المسار</span>
              <div className="chips">
                {tracks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`chip${trackId === t.id ? " on" : ""}`}
                    aria-pressed={trackId === t.id}
                    onClick={() => setTrackId(t.id)}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="warn-strip" data->
              صفك مالوش شعب، فكل مواد الصف هتفتح لك على طول.
            </p>
          )}

          <span className="lbl">السنة الدراسية والترم</span>
          <div className="chips" style={{ alignItems: "center" }}>
            {[
              { code: "term1", label: "الترم الأول" },
              { code: "term2", label: "الترم الثاني" },
              { code: "full_year", label: "العام كاملًا" },
            ].map((t) => (
              <button
                key={t.code}
                type="button"
                className={`chip teal${term === t.code ? " on" : ""}`}
                aria-pressed={term === t.code}
                onClick={() => setTerm(t.code)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {error ? (
            <p role="alert" className="warn-strip">
              {error}
            </p>
          ) : null}
          <div className="ob-nav">
            <button
              type="button"
              className="back-btn"
              onClick={() => {
                setError(null);
                setStep(0);
              }}
            >
              → رجوع
            </button>
            <button type="button" className="btn" onClick={next}>
              التالي ←
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div className="success-ic">
            <DemoIcon name="check" />
          </div>
          <h1 style={{ textAlign: "center" }}>كل شيء جاهز يا {firstName}</h1>
          <p className="sub">
            راجع بياناتك، واضغط ابدأ — المنصة هتفتح على طول.
          </p>
          <div className="summary">
            <div className="row">
              <span className="muted">الاسم</span>
              <b>{fullName.trim() || "—"}</b>
            </div>
            <div className="row">
              <span className="muted">نوع الحساب</span>
              <b>طالب</b>
            </div>
            <div className="row">
              <span className="muted">الصف</span>
              <b>{gradeTitle}</b>
            </div>
            <div className="row">
              <span className="muted">النظام والشعبة</span>
              <b>
                {systemKind === "general" ? "ثانوية عامة" : "بكالوريا مصرية"}
                {selectedTrack ? ` — ${selectedTrack.name}` : ""}
              </b>
            </div>
            <div className="row">
              <span className="muted">اللغة الثانية</span>
              <b className="summary-lang">
                {secondLanguage ? <LanguageFlag code={secondLanguage} /> : null}
                {SECOND_LANGUAGES.find((item) => item.code === secondLanguage)
                  ?.label ?? "—"}
              </b>
            </div>
            <div className="row">
              <span className="muted">الترم</span>
              <b>
                {term === "term1"
                  ? "الترم الأول"
                  : term === "term2"
                    ? "الترم الثاني"
                    : "العام كاملًا"}
              </b>
            </div>
            {profileState?.email ? (
              <div className="row">
                <span className="muted">البريد المسجل</span>
                <b dir="ltr">{profileState.email}</b>
              </div>
            ) : null}
            <div className="row">
              <span className="muted">التحقق وكلمة السر</span>
              <b>بريد موثق ✓ • كلمة سر معيّنة ✓</b>
            </div>
          </div>

          {openSubjects.length ? (
            <>
              <span className="lbl">موادك — كلها مفتوحة تلقائيًا ✓</span>
              <div className="open-subjects">
                {openSubjects.map((s) => (
                  <span key={s}>
                    {subjectDef(s).ic} {s}
                  </span>
                ))}
              </div>
            </>
          ) : null}
          <p className="small muted" style={{ marginTop: ".8rem" }}>
            مش محتاج تختار مواد؛ كل مواد صفك ونظامك وشعبتك وترمك جاهزة جوه.
          </p>
          {systemKind === "bacc" ? (
            <p className="warn-strip">
              تنبيه: مواد البكالوريا المعروضة مسودة تجريبية لحين التأكيد الرسمي، ومش
              مخلوطة بمواد الثانوية العامة.
            </p>
          ) : null}

          <div className="profile-lock-warn" role="alert">
            <b>
              <DemoIcon name="lock" /> قبل ما تضغط «ابدأ التعلم» — راجع بياناتك للمرة
              الأخيرة
            </b>
            <p>
              الصف والنظام والشعبة واللغة الثانية والسنة والترم اللي فوق هم اللي هيحددوا موادك
              ومنهجك. لو أي معلومة غلط ارجع وصححها دلوقتي، لأن{" "}
              <b>بعد التأكيد ممنوع تغييرها من حساب الطالب</b>.
            </p>
            <button
              type="button"
              className={`profile-ack${acknowledged ? " on" : ""}`}
              aria-pressed={acknowledged}
              onClick={() => setAcknowledged((v) => !v)}
            >
              <span className="ack-box">
                {acknowledged ? <DemoIcon name="check" /> : null}
              </span>
              <span>
                أقرّ إن معلومات صفي ونظامي وشعبتي ولغتي الثانية وسنتي وترمي صحيحة، وفاهم إني مش هقدر
                أغيّرها بعد التأكيد.
              </span>
            </button>
          </div>

          {error ? (
            <p role="alert" className="warn-strip">
              {error}
            </p>
          ) : null}

          <div className="ob-nav">
            <button
              type="button"
              className="back-btn"
              onClick={() => {
                setError(null);
                setStep(2);
              }}
            >
              → رجوع
            </button>
            <button
              type="submit"
              className="btn teal"
              style={{ fontSize: "1.12rem" }}
              disabled={submitting || !acknowledged}
              aria-disabled={submitting || !acknowledged}
              title={!acknowledged ? "أكّد إقرار صحة معلومات الصف الأول" : undefined}
            >
              {submitting ? (
                <>
                  <DemoSpinner size={16} />
                  بيجهّز موادك…
                </>
              ) : (
                "ابدأ التعلم"
              )}
            </button>
          </div>
          {!acknowledged ? (
            <p className="small muted" style={{ textAlign: "center", marginTop: ".7rem" }}>
              زر «ابدأ التعلم» هيتفعّل بعد ما تأكد الإقرار اللي فوق.
            </p>
          ) : null}
        </form>
      )}
    </AuthShell>
  );
}
