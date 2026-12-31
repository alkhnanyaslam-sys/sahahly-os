"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MagicStat, SpotlightCard, VideoHero, VideoMarquee } from "./VideoMagic";
import SensitiveScreenGuard from "@/components/student/SensitiveScreenGuard";

/**
 * محاضرات الفيديو للطالب: محاضرات مجموعته بس وبمقعد، مرتا مشاهدة
 * والخروج يستهلك مرة، علامة هادية متحركة باسمه وكوده، روابط موقعة
 * قصيرة، واجب/امتحان إلكتروني وملفات شرح، وكود/طلب إعادة تفعيل.
 */

interface Course {
  id: string; title: string; description: string | null; coverUrl: string | null;
  teacherName?: string; subject?: string; groupName?: string; hasSeat: boolean; lectureCount: number;
}
interface LectureGate {
  locked: boolean; previousLectureId: string | null; previousLectureTitle: string | null;
  missing: { kind: "homework" | "exam"; assessmentId: string; title: string }[];
}
interface Lecture {
  id: string;
  course_id: string | null;
  sort_order: number;
  locked?: boolean;
  gate?: LectureGate;
  title: string;
  description: string | null;
  duration_seconds: number | null;
  homework_assessment_id: string | null;
  exam_assessment_id: string | null;
  expires_at: string | null;
  viewsTotal: number;
  viewsUsed: number;
  viewsLeft: number;
  teacherName?: string; subject?: string; groupName?: string; studentCode?: string; hasSeat?: boolean;
  assets: { id: string; kind: string; title: string; url: string | null }[];
}

interface Data {
  linked: boolean;
  hasSeat?: boolean;
  studentName?: string;
  studentCode?: string;
  memberships?: { teacherId: string; teacherName: string; subject: string; groupName: string; studentCode: string; hasSeat: boolean }[];
  playbackConfigured?: boolean;
  settings: { reactivation_price: number; views_per_lecture: number };
  courses?: Course[];
  lectures: Lecture[];
}

function deviceId(): string {
  try {
    let id = localStorage.getItem("nz-video-device");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("nz-video-device", id);
    }
    return id;
  } catch {
    return "unknown-device";
  }
}

export default function VideoStudent({ focusId }: { focusId?: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [playing, setPlaying] = useState<{
    lectureId: string;
    sessionId: string;
    url: string;
    watermark: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [watermarkPos, setWatermarkPos] = useState({ top: "12%", right: "8%" });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const segmentStartRef = useRef(0);
  const renewingRef = useRef(false);
  const lastRenewRef = useRef(0);
  const playingRef = useRef<typeof playing>(null);
  playingRef.current = playing;

  const load = useCallback(async () => {
    const response = await fetch("/api/video/student");
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "مقدرناش نقرأ محاضراتك.");
      return;
    }
    setData(body as Data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // علامة هادية: موضعها بيتنقل بهدوء كل 25 ثانية، شفافة وخفيفة.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setWatermarkPos({
        top: `${8 + Math.random() * 70}%`,
        right: `${5 + Math.random() * 65}%`,
      });
    }, 25000);
    return () => clearInterval(timer);
  }, [playing]);

  const send = useCallback(async (payload: Record<string, unknown>) => {
    const response = await fetch("/api/video/student", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({}));
    return { ok: response.ok, body };
  }, []);

  const endSession = useCallback(
    (completed = false) => {
      const current = playingRef.current;
      if (!current) return;
      const position = videoRef.current?.currentTime ?? 0;
      const payload = JSON.stringify({
        action: "end",
        lectureId: current.lectureId,
        sessionId: current.sessionId,
        deviceId: deviceId(),
        positionSeconds: position,
        segmentStart: segmentStartRef.current,
        segmentEnd: position,
        completed,
      });
      // الخروج يستهلك مرة: الإنهاء بيتبعت حتى مع إغلاق الصفحة.
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/video/student",
          new Blob([payload], { type: "application/json" })
        );
      } else {
        void fetch("/api/video/student", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: payload,
          keepalive: true,
        });
      }
      setPlaying(null);
    },
    []
  );

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") endSession(false);
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [endSession]);

  // نبضة كل 12 ثانية: مقطع مشاهد فعليًا + تجديد رابط التشغيل الموقّع.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.paused) return;
      const position = video.currentTime;
      const { ok, body } = await send({
        action: "heartbeat",
        lectureId: playing.lectureId,
        sessionId: playing.sessionId,
        deviceId: deviceId(),
        positionSeconds: position,
        segmentStart: segmentStartRef.current,
        segmentEnd: position,
      });
      segmentStartRef.current = position;
      if (ok && body.playbackUrl) {
        sessionStorage.setItem(`nz-video-url-${playing.lectureId}`, body.playbackUrl);
      }
    }, 12000);
    return () => clearInterval(timer);
  }, [playing, send]);

  const renewPlayback = useCallback(async () => {
    const current = playingRef.current;
    const video = videoRef.current;
    if (!current || !video || renewingRef.current) return;
    if (Date.now() - lastRenewRef.current < 30_000) return;
    lastRenewRef.current = Date.now();
    renewingRef.current = true;
    try {
      const position = video.currentTime;
      const wasPaused = video.paused;
      const { ok, body } = await send({
        action: "heartbeat",
        lectureId: current.lectureId,
        sessionId: current.sessionId,
        deviceId: deviceId(),
        positionSeconds: position,
        segmentStart: segmentStartRef.current,
        segmentEnd: position,
      });
      if (!ok || !body.playbackUrl) return;
      sessionStorage.setItem(`nz-video-url-${current.lectureId}`, body.playbackUrl);
      const restore = () => {
        video.removeEventListener("loadedmetadata", restore);
        video.currentTime = position;
        segmentStartRef.current = position;
        if (!wasPaused) void video.play().catch(() => undefined);
      };
      video.addEventListener("loadedmetadata", restore);
      setPlaying({ ...current, url: body.playbackUrl });
    } finally {
      renewingRef.current = false;
    }
  }, [send]);

  // تجديد قبل انتهاء توكن 15 دقيقة، واستئناف تلقائي عند خطأ رابط منتهي.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => void renewPlayback(), 10 * 60_000);
    return () => clearInterval(timer);
  }, [playing, renewPlayback]);

  async function start(lecture: Lecture) {
    setError("");
    const { ok, body } = await send({
      action: "start",
      lectureId: lecture.id,
      deviceId: deviceId(),
    });
    if (!ok) {
      setError(body.error ?? "مقدرناش نبدأ المشاهدة.");
      return;
    }
    segmentStartRef.current = 0;
    setPlaying({
      lectureId: lecture.id,
      sessionId: body.sessionId,
      url: body.playbackUrl,
      watermark: body.watermark ?? `${data?.studentName ?? ""} • ${data?.studentCode ?? ""}`,
    });
    setNotice(
      body.resumed
        ? "كمّلنا نفس مرة المشاهدة من غير استهلاك جديد."
        : `بدأت مرة مشاهدة. فاضل لك ${body.viewsLeft} مرة بعد دي، والخروج بيستهلك المرة.`
    );
    await load();
  }

  if (!data) return <p className="p-4">{error || "بنحمّل محاضراتك…"}</p>;
  const focusedCourseId = focusId ? data.lectures.find((l) => l.id === focusId)?.course_id ?? "" : "";
  const activeCourseId = selectedCourseId || focusedCourseId || data.courses?.[0]?.id || "";
  const lectures = data.lectures.filter((l) => !activeCourseId || l.course_id === activeCourseId);

  const totalViewsLeft = lectures.reduce((sum, lecture) => sum + lecture.viewsLeft, 0);
  const soonestExpiry = lectures
    .map((lecture) => lecture.expires_at)
    .filter(Boolean)
    .sort()[0];
  const daysLeft = soonestExpiry
    ? Math.max(0, Math.ceil((new Date(soonestExpiry).getTime() - Date.now()) / 86400000))
    : 0;

  return (
    <div className="space-y-5">
      <VideoHero eyebrow="محاضرات مدرسينك • كل مدرس ومجموعته لوحدهم" title="محاضراتك المحمية" glow="بعلامة هادية">
        <p>مرتا مشاهدة لكل محاضرة والخروج بيستهلك مرة، والواجب والامتحان كويز إلكتروني جنب المحاضرة وملفات الشرح.</p>
      </VideoHero>
      <VideoMarquee items={["محاضرة مجموعتك بس","إشعار عند نزول محاضرة","علامة هادية باسمك وكودك","مرتا مشاهدة","كود إعادة تفعيل مرة واحدة","واجب وامتحان إلكتروني","المحاضرة شهر وتتحذف"]} />
      {data.linked && data.hasSeat && (
        <div className="nz-video-stats">
          <MagicStat label="محاضرات متاحة لمجموعاتك" value={lectures.length} />
          <MagicStat label="مرات مشاهدة متبقية" value={totalViewsLeft} />
          <MagicStat label="أيام لأقرب حذف" value={daysLeft} pct={Math.min(100, (daysLeft / 30) * 100)} />
        </div>
      )}
      {error && <div className="rounded-xl bg-red-50 p-3 text-red-800">{error}</div>}
      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-emerald-900">{notice}</div>}
      {!data.linked && (
        <p className="rounded-xl border p-4">
          حسابك مش مربوط بمدرس لسه. انضم لمدرسك الأول عشان محاضرات مجموعتك تظهر لك.
        </p>
      )}
      {data.courses?.length ? (
        <section aria-label="كورسات الفيديو">
          <h3 className="mb-3 text-lg font-extrabold">كورساتك</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.courses.map((course) => (
              <button key={course.id} type="button" onClick={() => setSelectedCourseId(course.id)}
                className={`overflow-hidden rounded-2xl border text-right ${activeCourseId === course.id ? "ring-2 ring-teal-600" : ""}`}>
                {course.coverUrl ? <img src={course.coverUrl} alt={`غلاف ${course.title}`} className="aspect-video w-full object-cover" /> :
                  <span className="grid aspect-video place-items-center bg-slate-900 p-4 text-center text-lg font-extrabold text-white">{course.title}</span>}
                <span className="block space-y-1 p-3">
                  <b className="block">{course.title}</b>
                  {course.description && <span className="block text-sm text-slate-500">{course.description}</span>}
                  <span className="block text-sm">{course.teacherName} — {course.subject} — {course.groupName}</span>
                  <span className="block text-sm">{course.lectureCount} محاضرة{course.hasSeat ? "" : " · لسه مفيش مقعد فيديو"}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {data.memberships?.length ? (
        <section className="grid gap-2" aria-label="مدرسيني ومجموعاتي في الفيديو">
          {data.memberships.map((membership) => (
            <p key={`${membership.teacherId}-${membership.groupName}`} className="rounded-xl border p-3">
              <b>{membership.teacherName} — {membership.subject} — {membership.groupName}</b>
              {" • كودك: "}<b dir="ltr">{membership.studentCode}</b>
              {membership.hasSeat ? " • مقعد الفيديو مفعّل" : " • لسه مفيش مقعد فيديو عند المدرس ده"}
            </p>
          ))}
        </section>
      ) : null}
      {data.linked && lectures.length === 0 && (
        <p className="rounded-xl border p-4">لسه مفيش محاضرات منشورة لمجموعاتك.</p>
      )}

      {playing && (
        <SensitiveScreenGuard surface="video" resourceId={playing.lectureId} label="المحاضرة محمية">
        <section className="rounded-2xl border p-3">
          <div className="relative overflow-hidden rounded-xl bg-black" onContextMenu={(e) => e.preventDefault()}>
            <video
              ref={videoRef}
              src={playing.url}
              controls
              autoPlay
              controlsList="nodownload"
              disablePictureInPicture
              className="w-full"
              onSeeked={() => {
                segmentStartRef.current = videoRef.current?.currentTime ?? 0;
              }}
              onEnded={() => endSession(true)}
              onError={() => void renewPlayback()}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute select-none text-sm font-semibold text-white/35 transition-all duration-1000"
              style={{ top: watermarkPos.top, right: watermarkPos.right }}
            >
              {playing.watermark}
            </span>
          </div>
          <button className="mt-2 rounded-xl border px-3 py-2" onClick={() => { endSession(false); void load(); }}>
            اخرج من المشاهدة (بيستهلك المرة)
          </button>
        </section>
        </SensitiveScreenGuard>
      )}

      {lectures.map((lecture, lectureIndex) => (
        <SpotlightCard key={lecture.id} className="nz-video-lecture">
          <p className="text-sm font-bold">{lecture.teacherName} — {lecture.subject} — {lecture.groupName} • كودك: <span dir="ltr">{lecture.studentCode}</span></p>
          <h3 className="font-bold">{lectureIndex + 1}. {lecture.title}{lecture.locked ? " 🔒" : ""}</h3>
          {lecture.locked && lecture.gate && (
            <div className="mt-2 rounded-xl bg-amber-50 p-3 text-amber-950">
              <p className="font-bold">المحاضرة دي مقفولة لحد ما تسلّم المطلوب من المحاضرة اللي قبلها{lecture.gate.previousLectureTitle ? ` «${lecture.gate.previousLectureTitle}»` : ""}.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {lecture.gate.missing.map((item) => (
                  <Link key={item.assessmentId} className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white" href={`/student/assessments/${item.assessmentId}`}>
                    سلّم {item.kind === "homework" ? "الواجب" : "الامتحان"}: {item.title}
                  </Link>
                ))}
              </div>
            </div>
          )}
          {lecture.description && <p>{lecture.description}</p>}
          <p className="text-sm">
            مرات المشاهدة: فاضل {lecture.viewsLeft} من {lecture.viewsTotal}
            {lecture.expires_at &&
              ` — متاحة لحد ${new Date(lecture.expires_at).toLocaleDateString("ar-EG")}`}
          </p>
          <div className="nz-video-progress" aria-label={`متبقي ${lecture.viewsLeft} من ${lecture.viewsTotal}`}>
            <i style={{ width: `${lecture.viewsTotal ? (lecture.viewsLeft / lecture.viewsTotal) * 100 : 0}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {!lecture.locked && playing?.lectureId !== lecture.id && lecture.viewsLeft > 0 && lecture.hasSeat && (
              <button className="rounded-xl bg-teal-700 px-4 py-2 text-white nz-magic-shine" onClick={() => void start(lecture)}>
                شاهد المحاضرة
              </button>
            )}
            {!lecture.locked && lecture.hasSeat && lecture.homework_assessment_id && (
              <Link className="rounded-xl border px-3 py-2" href={`/student/assessments/${lecture.homework_assessment_id}`}>
                واجب المحاضرة
              </Link>
            )}
            {!lecture.locked && lecture.hasSeat && lecture.exam_assessment_id && (
              <Link className="rounded-xl border px-3 py-2" href={`/student/assessments/${lecture.exam_assessment_id}`}>
                امتحان المحاضرة
              </Link>
            )}
            {lecture.assets.map((asset) =>
              asset.url ? (
                <a key={asset.id} className="rounded-xl border px-3 py-2" href={asset.url} target="_blank" rel="noreferrer">
                  {asset.kind === "training" ? "ملف تدريب" : "ملف شرح"}: {asset.title}
                </a>
              ) : null
            )}
          </div>
          {!lecture.hasSeat && <p className="mt-2 text-sm">لسه معندكش مقعد فيديو عند {lecture.teacherName}. كلّمه يفعّلك مقعد.</p>}
          {!lecture.locked && lecture.hasSeat && lecture.viewsLeft === 0 && (
            <div className="mt-3 rounded-xl bg-amber-50 p-3">
              <p>
                خلصت مرات مشاهدتك. إعادة التفعيل {data.settings.reactivation_price}{" "}
                جنيه أو بكود محاضرة مرة واحدة.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="كود إعادة التفعيل"
                  className="rounded-lg border p-2"
                />
                <button
                  className="rounded-xl border px-3 py-2"
                  onClick={async () => {
                    const { ok, body } = await send({ action: "redeem_code", lectureId: lecture.id, code });
                    if (!ok) setError(body.error ?? "الكود مش صالح.");
                    else {
                      setNotice(`اتفعّلت ${body.grantedViews} مرات مشاهدة جديدة.`);
                      await load();
                    }
                  }}
                >
                  فعّل بالكود
                </button>
                <button
                  className="rounded-xl bg-teal-700 px-3 py-2 text-white nz-magic-shine"
                  onClick={async () => {
                    const { ok, body } = await send({ action: "request_reactivation", lectureId: lecture.id });
                    if (!ok) setError(body.error ?? "مقدرناش نسجل الطلب.");
                    else setNotice(body.message);
                  }}
                >
                  اطلب إعادة تفعيل ({data.settings.reactivation_price} جنيه)
                </button>
              </div>
            </div>
          )}
        </SpotlightCard>
      ))}
    </div>
  );
}
