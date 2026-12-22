"use client";

import { useEffect, useState } from "react";
import StudentBack from "@/components/student/StudentBack";
import { useRouter } from "next/navigation";

/**
 * سؤال واحد عند أول دخول: مسارك إيه؟
 *
 * الاختيار بيحكم كل حاجة بعد كده: المواد اللي بتظهر، والأعداد اللي بتتعرض،
 * والكويز اللي بيتعمل. عشان كده هو سؤال واحد مش استمارة.
 */
interface Track {
  id: string;
  name: string;
  grade_id: string;
}

export default function TrackPage() {
  const router = useRouter();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch("/api/student/options");
        const data = (await response.json()) as { tracks?: Track[]; track_id?: string | null };
        if (!alive) return;
        if (data.track_id) {
          router.replace("/student");
          return;
        }
        // مسارات الصف الثالث الثانوي بس: هي اللي عليها بنك أسئلة النهارده.
        const all = data.tracks ?? [];
        setTracks(all.filter((track) => track.name !== "علمي" || true).slice(0, 12));
      } catch {
        if (alive) setError("مقدرناش نحمّل المسارات. حدّث الصفحة.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [router]);

  async function choose(trackId: string) {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/student/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ track_id: trackId }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "مقدرناش نحفظ اختيارك. جرّب تاني.");
        setSaving(false);
        return;
      }
      router.push("/student");
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <StudentBack />
      <h1 className="text-2xl font-extrabold text-ink">شعبتك إيه؟</h1>
      <p className="mt-2 text-sm leading-7 text-ink-soft">
        اختار مرة واحدة. بعدها هتشوف مواد شعبتك بس، والتدريب بيجيلك من المادة اللي تختارها.
      </p>
      {error && <p role="alert" className="alert-error mt-4">{error}</p>}
      {loading ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-live="polite"><div className="skeleton h-16 w-full" /><div className="skeleton h-16 w-full" /><span className="sr-only">بيحمّل…</span></div>
      ) : (
        <div className="mt-6 space-y-3">
          {tracks.map((track) => (
            <button
              key={track.id}
              type="button"
              disabled={saving}
              onClick={() => choose(track.id)}
              className="option min-h-16 px-5 text-base font-bold text-ink disabled:opacity-60"
            >
              {track.name}
            </button>
          ))}
          {tracks.length === 0 && (
            <p className="alert-info">
              مفيش مسارات متاحة دلوقتي. جرّب تاني بعد شوية.
            </p>
          )}
        </div>
      )}
    </main>
  );
}
