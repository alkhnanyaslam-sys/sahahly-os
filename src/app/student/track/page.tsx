"use client";

import { useEffect, useMemo, useState } from "react";
import StudentBack from "@/components/student/StudentBack";
import { useRouter } from "next/navigation";

/**
 * صفك وشعبتك — أول مرة، واستكمال ملف ناقص، وتغيير لاحق.
 *
 * الاختيار بيحكم المواد اللي بتظهر في كل الأسطح (التخصيص الموحد).
 * الصفحة بتعرض شعب صف الطالب بس، ولو ملفه ناقص صف بتخليه يختاره
 * الأول. التغيير بعد الاختيار مسموح بتأكيد، وسجل الاختبارات
 * والتقدم ما بيتمسش.
 */
interface Track {
  id: string;
  name: string;
  grade_id: string;
}
interface Grade {
  id: string;
  name: string;
  has_tracks: boolean;
}

export default function TrackPage() {
  const router = useRouter();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [gradeId, setGradeId] = useState<string | null>(null);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch("/api/student/options");
        const data = (await response.json()) as {
          tracks?: Track[];
          grades?: Grade[];
          track_id?: string | null;
          grade_id?: string | null;
        };
        if (!alive) return;
        setTracks(data.tracks ?? []);
        setGrades(data.grades ?? []);
        setGradeId(data.grade_id ?? null);
        setCurrentTrackId(data.track_id ?? null);
      } catch {
        if (alive) setError("مقدرناش نحمّل الصفوف والشعب. حدّث الصفحة.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const grade = grades.find((item) => item.id === gradeId) ?? null;
  const gradeTracks = useMemo(
    () => tracks.filter((track) => track.grade_id === gradeId),
    [tracks, gradeId]
  );
  const gradeHasTracks = Boolean(grade?.has_tracks || gradeTracks.length > 0);

  async function save(body: { track_id?: string; grade_id?: string }) {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/student/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "مقدرناش نحفظ اختيارك. جرّب تاني.");
        setSaving(false);
        return;
      }
      router.push("/student");
      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setSaving(false);
    }
  }

  function chooseTrack(track: Track) {
    if (track.id === currentTrackId) {
      router.push("/student");
      return;
    }
    if (
      currentTrackId &&
      !window.confirm(
        "تغيير الشعبة هيغيّر المواد اللي بتظهر لك في كل المنصة. سجل اختباراتك وتقدمك هيفضل زي ما هو. متأكد؟"
      )
    ) {
      return;
    }
    void save({ track_id: track.id });
  }

  function chooseGrade(next: Grade) {
    const nextHasTracks =
      next.has_tracks || tracks.some((track) => track.grade_id === next.id);
    if (next.id === gradeId && !nextHasTracks) {
      router.push("/student");
      return;
    }
    if (
      gradeId &&
      next.id !== gradeId &&
      !window.confirm(
        "تغيير الصف هيغيّر المواد اللي بتظهر لك في كل المنصة. سجل اختباراتك وتقدمك هيفضل زي ما هو. متأكد؟"
      )
    ) {
      return;
    }
    setGradeId(next.id);
    if (!nextHasTracks) void save({ grade_id: next.id });
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <StudentBack />
      <h1 className="text-2xl font-extrabold text-ink">صفك وشعبتك</h1>
      <p className="mt-2 text-sm leading-7 text-ink-soft">
        اختار صفك وشعبتك، وبعدها هتشوف مواد مسارك بس في كل المنصة.
        تقدر تغيّر اختيارك بعدين من هنا، وسجل اختباراتك هيفضل زي ما هو.
      </p>
      {error && <p role="alert" className="alert-error mt-4">{error}</p>}
      {loading ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-live="polite">
          <div className="skeleton h-16 w-full" />
          <div className="skeleton h-16 w-full" />
          <span className="sr-only">بيحمّل…</span>
        </div>
      ) : (
        <>
          <h2 className="mt-6 text-base font-bold text-ink">الصف</h2>
          <div className="mt-3 space-y-3">
            {grades.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={saving}
                aria-pressed={item.id === gradeId}
                onClick={() => chooseGrade(item)}
                className="option min-h-14 px-5 text-base font-bold text-ink disabled:opacity-60"
              >
                {item.name}
                {item.id === gradeId ? " — صفك الحالي" : ""}
              </button>
            ))}
            {grades.length === 0 && (
              <p className="alert-info">مفيش صفوف متاحة دلوقتي. جرّب تاني بعد شوية.</p>
            )}
          </div>

          {grade && gradeHasTracks && (
            <>
              <h2 className="mt-8 text-base font-bold text-ink">
                شعبة {grade.name}
              </h2>
              <div className="mt-3 space-y-3">
                {gradeTracks.map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={track.id === currentTrackId}
                    onClick={() => chooseTrack(track)}
                    className="option min-h-16 px-5 text-base font-bold text-ink disabled:opacity-60"
                  >
                    {track.name}
                    {track.id === currentTrackId ? " — شعبتك الحالية" : ""}
                  </button>
                ))}
                {gradeTracks.length === 0 && (
                  <p className="alert-info">مفيش شعب متاحة لصفك دلوقتي.</p>
                )}
              </div>
            </>
          )}
        </>
      )}
    </main>
  );
}
