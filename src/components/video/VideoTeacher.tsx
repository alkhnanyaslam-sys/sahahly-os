"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CompressionSteps, MagicStat, SpotlightCard, type CompressionStage } from "./VideoMagic";
import { proVideoWhatsAppHref } from "@/lib/wa-link";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { useVideoUploads } from "./VideoUploadProvider";

/**
 * قسم الفيديو للمدرس: تفعيل بالاتفاق، مقاعد، رفع ببوابة ضغط وفحص
 * (720p واضحة بصوت نقي وحجم أصغر، معاينة وحجم قبل/بعد)، نشر
 * لمجموعة واحدة، واجب/امتحان كويز إلكتروني، أكواد إعادة تفعيل،
 * وتحليل مشاهدة لكل طالب.
 */

interface Course {
  id: string; group_id: string; title: string; description: string | null;
  coverUrl: string | null; sort_order: number; status: string;
}
interface Lecture {
  id: string;
  course_id: string | null;
  sort_order: number;
  group_id: string;
  title: string;
  status: string;
  duration_seconds: number | null;
  height: number | null;
  original_size_bytes: number | null;
  compressed_size_bytes: number | null;
  homework_assessment_id: string | null;
  exam_assessment_id: string | null;
  expires_at: string | null;
  client_upload_id?: string | null;
  upload_total_parts?: number | null;
  upload_completed_parts?: unknown;
  upload_uploaded_bytes?: number | null;
  upload_error?: string | null;
  mime_type?: string | null;
}

interface Overview {
  isPro: boolean;
  settings: {
    base_price: number;
    list_price: number;
    launch_offer: boolean;
    extra_seat_price: number;
    reactivation_price: number;
    teacher_reactivation_share_pct: number;
    views_per_lecture: number;
    retention_days: number;
  };
  subscription: {
    status: string;
    agreed_videos_per_month: number;
    agreed_seats: number;
    ends_at: string | null;
  } | null;
  subscriptionLive: boolean;
  storageConfigured: boolean;
  playbackConfigured: boolean;
  videosThisMonth: number;
  seatsUsed: number;
  groups: { id: string; name: string }[];
  courses: Course[];
  lectures: Lecture[];
  seats: { student_id: string }[];
  students: {
    id: string;
    name: string;
    group_id: string | null;
    portal_user_id: string | null;
  }[];
  orders: { id: string; kind: string; quantity: number; amount: number; status: string }[];
  reactivationEarnings: { gross: number; teacherCommission: number; ownerAmount: number };
  analytics: {
    lectureId: string;
    viewers: number;
    sessions: number;
    avgCompletionPct: number;
    exhausted: number;
    students: {
      studentId: string;
      name: string;
      watchedSeconds: number;
      sessions: number;
      completionPct: number;
      viewsUsed: number;
      viewsTotal: number;
    }[];
  }[];
}

interface Probe {
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number;
  height: number;
}

function mb(bytes: number | null | undefined): string {
  if (!bytes) return "—";
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function probeFile(file: File): Promise<Probe> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("مش عارفين نقرأ الفيديو."));
    });
    return {
      mimeType: file.type || "video/mp4",
      sizeBytes: file.size,
      durationSeconds: video.duration,
      width: video.videoWidth,
      height: video.videoHeight,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * ضغط في متصفح المدرس لملف 720p المعتمد: إعادة ترميز بالكانفس
 * بمعدل 1.6Mbps فيديو وصوت نقي 96kbps. بياخد وقت المحاضرة نفسها،
 * فمناسب للملفات القصيرة؛ الطويلة الأفضل تضغطها قبل الرفع وهتعدي
 * نفس البوابة. الناتج WebM واضح بحجم أصغر بكتير من الخام.
 */
async function compressInBrowser(
  file: File,
  onProgress: (pct: number) => void
): Promise<File> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = url;
  video.muted = false;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("مش عارفين نقرأ الفيديو للضغط."));
  });
  const scale = Math.min(1, 720 / (video.videoHeight || 720));
  const width = Math.round((video.videoWidth || 1280) * scale) & ~1;
  const height = Math.round((video.videoHeight || 720) * scale) & ~1;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("المتصفح مش داعم الضغط.");
  const canvasStream = canvas.captureStream(30);
  const audioCtx = new AudioContext();
  const source = audioCtx.createMediaElementSource(video);
  const destination = audioCtx.createMediaStreamDestination();
  source.connect(destination);
  const stream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]);
  const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
    ? "video/webm;codecs=vp9,opus"
    : "video/webm";
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: 1_600_000,
    audioBitsPerSecond: 96_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
  });
  let raf = 0;
  const draw = () => {
    ctx.drawImage(video, 0, 0, width, height);
    if (video.duration > 0) onProgress(Math.min(100, (video.currentTime / video.duration) * 100));
    if (!video.ended) raf = requestAnimationFrame(draw);
  };
  recorder.start(1000);
  draw();
  await video.play();
  await new Promise<void>((resolve) => {
    video.onended = () => resolve();
  });
  cancelAnimationFrame(raf);
  recorder.stop();
  const blob = await done;
  URL.revokeObjectURL(url);
  void audioCtx.close();
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + "-720p.webm", {
    type: "video/webm",
  });
}

export default function VideoTeacher() {
  const uploads = useVideoUploads();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [groupId, setGroupId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [courseTitle, setCourseTitle] = useState("");
  const [courseDescription, setCourseDescription] = useState("");
  const [courseGroupId, setCourseGroupId] = useState("");
  const [courseCover, setCourseCover] = useState<File | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [probe, setProbe] = useState<Probe | null>(null);
  const [compressedFile, setCompressedFile] = useState<File | null>(null);
  const [compressedProbe, setCompressedProbe] = useState<Probe | null>(null);
  const [compressPct, setCompressPct] = useState<number | null>(null);
  const [seatStudent, setSeatStudent] = useState("");
  const [extraSeats, setExtraSeats] = useState(10);
  const [quizLecture, setQuizLecture] = useState("");
  const [quizKind, setQuizKind] = useState<"homework" | "exam">("homework");
  const [quizDurationMinutes, setQuizDurationMinutes] = useState(30);
  const [quizDeadline, setQuizDeadline] = useState("");
  const [questions, setQuestions] = useState<
    { prompt: string; type: "mcq" | "essay"; options: string[]; correctIndex: number; points: number; imagePath: string | null }[]
  >([{ prompt: "", type: "mcq", options: ["", ""], correctIndex: 0, points: 1, imagePath: null }]);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const compressedPreviewRef = useRef<HTMLVideoElement | null>(null);

  function openQuiz(lectureId: string, kind: "homework" | "exam") {
    setQuizLecture(lectureId);
    setQuizKind(kind);
    setQuizDurationMinutes(kind === "homework" ? 30 : 60);
    const deadline = new Date(Date.now() + (kind === "homework" ? 7 : 3) * 86400000);
    deadline.setMinutes(deadline.getMinutes() - deadline.getTimezoneOffset());
    setQuizDeadline(deadline.toISOString().slice(0, 16));
  }

  const load = useCallback(async () => {
    const response = await fetch("/api/video/teacher");
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "مقدرناش نقرأ قسم الفيديو.");
      return;
    }
    setData(body as Overview);
    if (!groupId && body.groups?.[0]) setGroupId(body.groups[0].id);
    if (!courseGroupId && body.groups?.[0]) setCourseGroupId(body.groups[0].id);
    if (!courseId && body.courses?.[0]) {
      setCourseId(body.courses[0].id);
      setSelectedCourseId(body.courses[0].id);
      setGroupId(body.courses[0].group_id);
    }
  }, [groupId, courseGroupId, courseId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const course = params.get("courseId");
    const lecture = params.get("lectureId");
    if (course) {
      setCourseId(course);
      setSelectedCourseId(course);
    }
    if (lecture && data) {
      window.setTimeout(() => {
        document.getElementById(`video-lecture-${lecture}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
    }
    // قراءة رابط العودة مرة عند فتح القسم؛ تحديث البيانات لا يعيد التمرير.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(data)]);

  const uploadStates = uploads.jobs.map((job) => `${job.lectureId ?? job.id}:${job.state}`).join("|");
  useEffect(() => {
    if (uploads.jobs.some((job) => job.state === "ready")) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadStates]);

  useEffect(() => {
    if (!data?.lectures.some((lecture) => lecture.status === "uploading" || lecture.status === "upload_failed")) return;
    const timer = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(timer);
  }, [data, load]);

  async function act(payload: Record<string, unknown>, success: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/video/teacher", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "العملية فشلت.");
      setNotice(success);
      await load();
      return body;
    } catch (err) {
      setError(err instanceof Error ? err.message : "العملية فشلت.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function onCreateCourse() {
    if (courseTitle.trim().length < 2 || !courseGroupId) {
      setError("اكتب اسم الكورس واختار مجموعته.");
      return;
    }
    const body = await act(
      { action: "create_course", groupId: courseGroupId, title: courseTitle.trim(), description: courseDescription.trim() },
      "الكورس اتعمل. ادخل جواه وارفع محاضراته بالترتيب."
    );
    if (!body?.course) return;
    if (courseCover) {
      const form = new FormData();
      form.set("file", courseCover); form.set("courseId", body.course.id); form.set("kind", "course_cover");
      const response = await fetch("/api/video/teacher", { method: "PUT", body: form });
      const coverBody = await response.json().catch(() => ({}));
      if (!response.ok) { setError(coverBody.error ?? "الكورس اتعمل بس صورة الغلاف ما اترفعتش."); return; }
      setNotice("الكورس وصورة الغلاف اتعملوا. ادخل جواه وارفع المحاضرات.");
    }
    setCourseTitle(""); setCourseDescription(""); setCourseCover(null);
    setCourseId(body.course.id); setSelectedCourseId(body.course.id); setGroupId(body.course.group_id);
    await load();
  }

  async function onFileChosen(chosen: File | null) {
    setFile(chosen);
    setCompressedFile(null);
    setCompressedProbe(null);
    setProbe(null);
    if (!chosen) return;
    try {
      setProbe(await probeFile(chosen));
      if (previewRef.current) previewRef.current.src = URL.createObjectURL(chosen);
    } catch (err) {
      setError(err instanceof Error ? err.message : "مش عارفين نقرأ الفيديو.");
    }
  }

  async function onCompress() {
    if (!file) return;
    setBusy(true);
    setCompressPct(0);
    try {
      const compressed = await compressInBrowser(file, setCompressPct);
      setCompressedFile(compressed);
      setCompressedProbe(await probeFile(compressed));
      if (compressedPreviewRef.current) {
        compressedPreviewRef.current.src = URL.createObjectURL(compressed);
      }
      setNotice("اتضغط لـ720p. قارن المعاينة والحجم قبل/بعد، ولو عجبك ارفعه.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "الضغط فشل.");
    } finally {
      setBusy(false);
      setCompressPct(null);
    }
  }

  async function onUpload() {
    const uploadFile = compressedFile ?? file;
    const uploadProbe = compressedProbe ?? probe;
    if (!uploadFile || !uploadProbe || !courseId || title.trim().length < 2) {
      setError("اكتب عنوان واختار الكورس/القسم وملف فيديو.");
      return;
    }
    setError("");
    await uploads.startUpload({
      title: title.trim(),
      courseId,
      groupId,
      file: uploadFile,
      probe: {
        ...uploadProbe,
        originalSizeBytes: file?.size ?? uploadProbe.sizeBytes,
        compressedInBrowser: Boolean(compressedFile),
      },
    });
    setNotice("الرفع بدأ وبيكمل في الخلفية. تقدر تروح أي قسم وترجع؛ هتلاقي تقدم الرفع ظاهر قدامك، ولو حدثت الصفحة هنكمل من الأجزاء اللي وصلت.");
    setTitle("");
    setFile(null);
    setProbe(null);
    setCompressedFile(null);
    setCompressedProbe(null);
    window.setTimeout(() => void load(), 1200);
  }

  if (!data) return <p className="p-4">{error || "بنحمّل قسم الفيديو…"}</p>;
  const { subscription } = data;
  const seatIds = new Set(data.seats.map((s) => s.student_id));
  const estimated =
    probe && probe.durationSeconds > 0
      ? Math.round(((1600 + 96) * 1000 * probe.durationSeconds) / 8)
      : null;

  const compressionStage: CompressionStage = compressedFile ? 3 : compressPct != null ? 2 : probe ? 1 : file ? 1 : 0;
  const seatPct = subscription?.agreed_seats ? (data.seatsUsed / subscription.agreed_seats) * 100 : 0;
  const videoPct = subscription?.agreed_videos_per_month ? (data.videosThisMonth / subscription.agreed_videos_per_month) * 100 : 0;

  return (
    <div className="space-y-5">
      {error && <div className="rounded-xl bg-red-50 p-3 text-red-800">{error}</div>}
      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-emerald-900">{notice}</div>}

      {!data.subscriptionLive ? (
        <SpotlightCard>
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-slate-500">
              <DemoIcon name="lock" size={30} />
            </span>
            <h3 className="text-xl font-extrabold">قسم الفيديو مقفول</h3>
            {subscription?.status === "pending" ? (
              <p className="text-sm text-slate-500">طلبك قيد الاعتماد.</p>
            ) : null}
            <div className="flex flex-wrap justify-center gap-2">
              {data.isPro && !subscription ? (
                <button
                  className="rounded-xl bg-teal-700 px-5 py-2.5 font-bold text-white nz-magic-shine disabled:opacity-50"
                  disabled={busy}
                  onClick={async () => {
                    const body = await act(
                      { action: "request_activation", quantity: 4 },
                      "طلب التفعيل اتسجل."
                    );
                    if (body) window.location.href = proVideoWhatsAppHref();
                  }}
                >
                  اطلب تفعيل قسم الفيديو
                </button>
              ) : null}
              <a
                href={proVideoWhatsAppHref()}
                className="relative z-10 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#25d366] px-5 py-2.5 font-bold text-white nz-magic-shine"
              >
                فعّل الاحترافية والفيديو على واتساب
              </a>
            </div>
          </div>
        </SpotlightCard>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-xl font-extrabold">رفع حاجات الحصة</h3>
              <p className="text-sm text-slate-500">
                فيديوهات الشهر {data.videosThisMonth}/{subscription?.agreed_videos_per_month} ·
                المقاعد {data.seatsUsed}/{subscription?.agreed_seats}
                {subscription?.ends_at
                  ? ` · ينتهي ${new Date(subscription.ends_at).toLocaleDateString("ar-EG")}`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm">
                مقاعد مدفوعة
                <input type="number" min={1} value={extraSeats} onChange={(e) => setExtraSeats(Number(e.target.value))} className="mx-2 w-24 rounded-lg border p-2" />
              </label>
              <button className="rounded-xl border px-3 py-2" disabled={busy} onClick={() => void act({ action: "request_seats", quantity: extraSeats }, "طلب المقاعد اتسجل.")}>
                اطلب مقاعد
              </button>
              <button className="rounded-xl border px-3 py-2" disabled={busy} onClick={() => void act({ action: "request_videos", quantity: 1 }, "طلب فيديو زيادة اتسجل.")}>
                اطلب فيديو زيادة
              </button>
            </div>
          </div>
          <div className="nz-video-stats">
            <MagicStat label="فيديوهات الشهر المستخدمة" value={data.videosThisMonth} pct={videoPct} />
            <MagicStat label="مقاعد مشغولة" value={data.seatsUsed} pct={seatPct} />
            <MagicStat label="محاضرات مسجلة" value={data.lectures.length} />
          </div>
        </>
      )}

      {data.subscriptionLive && (
        <>
          <SpotlightCard>
            <h3 className="font-bold">كورساتك وباكيدجاتك</h3>
            <p className="text-sm text-slate-500">اعمل الكورس الأول بصورة غلاف، وبعدين ادخل جواه وارفع محاضراته مرتبة. الطالب مش هيفتح المحاضرة اللي بعدها غير لما يسلّم واجب وامتحان اللي قبلها.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input value={courseTitle} onChange={(e) => setCourseTitle(e.target.value)} placeholder="اسم الكورس — مثال: كورس الباب الأول" className="rounded-lg border p-2" />
              <select value={courseGroupId} onChange={(e) => setCourseGroupId(e.target.value)} className="rounded-lg border p-2">
                <option value="">مجموعة الكورس</option>
                {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
              <input value={courseDescription} onChange={(e) => setCourseDescription(e.target.value)} placeholder="وصف قصير للكورس (اختياري)" className="rounded-lg border p-2" />
              <label className="rounded-lg border p-2 text-sm">صورة غلاف الكورس
                <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block w-full" onChange={(e) => setCourseCover(e.target.files?.[0] ?? null)} />
              </label>
            </div>
            <button className="mt-3 rounded-xl bg-teal-700 px-4 py-2 font-bold text-white nz-magic-shine disabled:opacity-50" disabled={busy} onClick={() => void onCreateCourse()}>اعمل الكورس</button>
            {data.courses.length === 0 ? <p className="mt-3">لسه مفيش كورسات. اعمل أول كورس فوق.</p> : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.courses.map((course) => {
                  const count = data.lectures.filter((lecture) => lecture.course_id === course.id).length;
                  const groupName = data.groups.find((g) => g.id === course.group_id)?.name;
                  return (
                    <article key={course.id} className={`overflow-hidden rounded-2xl border ${selectedCourseId === course.id ? "ring-2 ring-teal-600" : ""}`}>
                      {course.coverUrl ? <img src={course.coverUrl} alt={`غلاف ${course.title}`} className="aspect-video w-full object-cover" /> :
                        <div className="grid aspect-video place-items-center bg-slate-900 p-4 text-center text-lg font-extrabold text-white">{course.title}</div>}
                      <div className="space-y-2 p-3">
                        <h4 className="font-extrabold">{course.title}</h4>
                        {course.description && <p className="text-sm text-slate-500">{course.description}</p>}
                        <p className="text-sm">{groupName} · {count} محاضرة</p>
                        <div className="flex flex-wrap gap-2">
                          <button className="rounded-lg bg-teal-700 px-3 py-1.5 text-white" onClick={() => { setSelectedCourseId(course.id); setCourseId(course.id); setGroupId(course.group_id); }}>ادخل الكورس وارفع</button>
                          <button className="rounded-lg border px-2 py-1.5" disabled={busy} onClick={() => void act({ action: "move_course", courseId: course.id, direction: "up" }, "ترتيب الكورس اتعدّل.")}>↑</button>
                          <button className="rounded-lg border px-2 py-1.5" disabled={busy} onClick={() => void act({ action: "move_course", courseId: course.id, direction: "down" }, "ترتيب الكورس اتعدّل.")}>↓</button>
                          <label className="cursor-pointer rounded-lg border px-2 py-1.5">غيّر الغلاف
                            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
                              const image = e.target.files?.[0]; if (!image) return;
                              const form = new FormData(); form.set("file", image); form.set("courseId", course.id); form.set("kind", "course_cover");
                              const response = await fetch("/api/video/teacher", { method: "PUT", body: form });
                              const body = await response.json().catch(() => ({}));
                              if (!response.ok) setError(body.error ?? "رفع الغلاف فشل."); else { setNotice("صورة غلاف الكورس اتحدّثت."); await load(); }
                            }} />
                          </label>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </SpotlightCard>

          <SpotlightCard>
            <h3 className="font-bold">المقاعد: مين يقدر يشاهد؟</h3>
            <p className="text-sm">المقعد لطالب مربوط بحساب بوابة بس، وعدد المقاعد هو المتفق عليه.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <select value={seatStudent} onChange={(e) => setSeatStudent(e.target.value)} className="rounded-lg border p-2">
                <option value="">اختار طالب</option>
                {data.students.filter((s) => !seatIds.has(s.id)).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.portal_user_id ? "" : " (غير مربوط بحساب)"}
                  </option>
                ))}
              </select>
              <button className="rounded-xl bg-teal-700 px-3 py-2 text-white nz-magic-shine" disabled={busy || !seatStudent} onClick={() => void act({ action: "assign_seat", studentId: seatStudent }, "المقعد اتسند للطالب.")}>
                اسند مقعد
              </button>
            </div>
            <ul className="mt-2 space-y-1">
              {data.students.filter((s) => seatIds.has(s.id)).map((s) => (
                <li key={s.id} className="flex items-center justify-between">
                  <span>{s.name}</span>
                  <button className="text-red-700" disabled={busy} onClick={() => void act({ action: "release_seat", studentId: s.id }, "المقعد اتحرر.")}>
                    حرّر المقعد
                  </button>
                </li>
              ))}
            </ul>
          </SpotlightCard>

          <SpotlightCard>
            <h3 className="font-bold">رفع محاضرة داخل كورس</h3>
            <CompressionSteps stage={compressionStage} pct={compressPct} detail={compressedProbe ? `اتضغطت من ${mb(probe?.sizeBytes)} إلى ${mb(compressedProbe.sizeBytes)}.` : probe ? `الحجم الحالي ${mb(probe.sizeBytes)}، والتقدير بعد الضغط ${mb(estimated)}.` : "اختار المحاضرة والمجموعة."} />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان المحاضرة" className="rounded-lg border p-2" />
              <select value={courseId} onChange={(e) => {
                const course = data.courses.find((item) => item.id === e.target.value);
                setCourseId(e.target.value); setSelectedCourseId(e.target.value);
                if (course) setGroupId(course.group_id);
              }} className="rounded-lg border p-2">
                <option value="">اختار الكورس/القسم</option>
                {data.courses.map((course) => (
                  <option key={course.id} value={course.id}>{course.title} — {data.groups.find((g) => g.id === course.group_id)?.name}</option>
                ))}
              </select>
              <input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => void onFileChosen(e.target.files?.[0] ?? null)} />
            </div>
            {probe && (
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div>
                  <p className="font-semibold">قبل الضغط: {mb(probe.sizeBytes)} — {probe.width}×{probe.height} — {Math.round(probe.durationSeconds / 60)} دقيقة</p>
                  <video ref={previewRef} controls className="mt-1 w-full rounded-xl bg-black" />
                </div>
                <div>
                  <p className="font-semibold">
                    بعد الضغط 720p: {compressedProbe ? mb(compressedProbe.sizeBytes) : `تقديري ${mb(estimated)}`}
                    {compressedProbe && ` — ${compressedProbe.width}×${compressedProbe.height}`}
                  </p>
                  <video ref={compressedPreviewRef} controls className="mt-1 w-full rounded-xl bg-black" />
                  {!compressedFile && (
                    <button className="mt-2 rounded-xl border px-3 py-2" disabled={busy} onClick={() => void onCompress()}>
                      اضغط في المتصفح لـ720p{compressPct != null ? ` (${Math.round(compressPct)}%)` : ""}
                    </button>
                  )}
                </div>
              </div>
            )}
            <button className="mt-3 rounded-xl bg-teal-700 px-4 py-2 text-white nz-magic-shine disabled:opacity-50" disabled={busy || !file} onClick={() => void onUpload()}>
              افحص وارفع{compressedFile ? " النسخة المضغوطة" : ""}
            </button>
          </SpotlightCard>
        </>
      )}

      {data.subscriptionLive && (
      <SpotlightCard>
        <h3 className="font-bold">محاضرات {data.courses.find((course) => course.id === selectedCourseId)?.title ?? "الكورس"} بالترتيب وتحليل المشاهدة</h3>
        {data.lectures.filter((lecture) => !selectedCourseId || lecture.course_id === selectedCourseId).length === 0 && <p>لسه مفيش محاضرات في الكورس ده.</p>}
        <ul className="space-y-3">
          {data.lectures.filter((lecture) => !selectedCourseId || lecture.course_id === selectedCourseId).map((lecture, lectureIndex) => {
            const stats = data.analytics.find((a) => a.lectureId === lecture.id);
            const uploadJob = uploads.jobs.find((job) => job.lectureId === lecture.id || (lecture.client_upload_id && job.clientUploadId === lecture.client_upload_id));
            const uploadPct = uploadJob?.fileSize
              ? Math.min(100, Math.round((uploadJob.uploadedBytes / uploadJob.fileSize) * 100))
              : lecture.compressed_size_bytes
                ? Math.min(100, Math.round((Number(lecture.upload_uploaded_bytes ?? 0) / lecture.compressed_size_bytes) * 100))
                : 0;
            const statusLabel =
              lecture.status === "published" ? "منشورة" :
              lecture.status === "ready" ? "جاهزة للنشر" :
              lecture.status === "uploading" ? `بيترفع ${uploadPct}%` :
              lecture.status === "upload_failed" ? `الرفع وقف عند ${uploadPct}%` :
              lecture.status === "pending_provider" ? "بانتظار ربط التخزين" :
              lecture.status === "archived" ? "مؤرشفة" : lecture.status;
            return (
              <li key={lecture.id} id={`video-lecture-${lecture.id}`} className="nz-video-lecture nz-magic-spot scroll-mt-32 rounded-xl border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{lectureIndex + 1}. {lecture.title}</strong>
                  <span>{statusLabel}</span>
                </div>
                <p className="text-sm">
                  الحجم قبل {mb(lecture.original_size_bytes)} / بعد {mb(lecture.compressed_size_bytes)}
                  {lecture.expires_at && ` — تتحذف ${new Date(lecture.expires_at).toLocaleDateString("ar-EG")}`}
                  {stats && ` — شاهد ${stats.viewers} طالب، ${stats.sessions} جلسة، متوسط إكمال ${stats.avgCompletionPct}%، خلّصوا مراتهم ${stats.exhausted}`}
                </p>
                {(lecture.status === "uploading" || lecture.status === "upload_failed" || uploadJob) && lecture.status !== "ready" && lecture.status !== "published" && (
                  <div className="mt-2 rounded-xl bg-slate-50 p-3">
                    <div className="h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadPct} aria-label={`تقدم رفع ${lecture.title}`}>
                      <div className={`h-full rounded-full ${lecture.status === "upload_failed" || uploadJob?.state === "failed" || uploadJob?.state === "needs_file" ? "bg-red-500" : "bg-teal-600"}`} style={{ width: `${uploadPct}%` }} />
                    </div>
                    <p className="mt-1 text-sm">
                      {uploadJob
                        ? uploadJob.state === "ready"
                          ? "الرفع كمل والمحاضرة جاهزة للنشر."
                          : uploadJob.state === "needs_file"
                            ? "المحاضرة محفوظة. اختار نفس ملف الفيديو وهنكمل من الأجزاء اللي وصلت، من غير محاضرة مكررة."
                            : uploadJob.state === "offline"
                              ? "الاتصال اتقطع. الأجزاء اللي وصلت محفوظة وهنكمل تلقائيًا لما الإنترنت يرجع."
                              : uploadJob.state === "paused"
                                ? "الرفع متوقف مؤقتًا والأجزاء اللي وصلت محفوظة."
                                : "الرفع بيكمل في الخلفية حتى لو رحت قسم تاني، وتقدمه ظاهر في مؤشر الرفع."
                        : "المحاضرة دي رفعها ما كملش. اختار نفس ملف الفيديو وهنكمل من الأجزاء اللي وصلت، من غير محاضرة مكررة."}
                    </p>
                    {(uploadJob?.error || lecture.upload_error) && (
                      <p className="mt-1 text-sm text-red-700">{uploadJob?.error || lecture.upload_error}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {uploadJob && ["paused", "failed", "offline"].includes(uploadJob.state) && (
                        <button className="rounded-lg bg-teal-700 px-3 py-1 text-white" onClick={() => uploads.retry(uploadJob.id)}>
                          استئناف الرفع
                        </button>
                      )}
                      {uploadJob && ["uploading", "creating", "queued", "completing"].includes(uploadJob.state) && (
                        <button className="rounded-lg border px-3 py-1" onClick={() => uploads.pause(uploadJob.id)}>
                          إيقاف مؤقت
                        </button>
                      )}
                      {(!uploadJob || uploadJob.state === "needs_file") && (
                        <label className="cursor-pointer rounded-lg bg-teal-700 px-3 py-1 text-white">
                          اختار نفس الملف واستأنف
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime"
                            className="hidden"
                            onChange={(event) => {
                              const chosen = event.target.files?.[0];
                              if (chosen) void uploads.resumeLecture(lecture, chosen);
                              event.target.value = "";
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}
                {stats && stats.students.length > 0 && (
                  <ul className="mt-1 text-sm">
                    {stats.students.map((s) => (
                      <li key={s.studentId}>
                        {s.name}: شاهد {Math.round(s.watchedSeconds / 60)} دقيقة فعليًا ({s.completionPct}%)، مرات {s.viewsUsed}/{s.viewsTotal}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {(lecture.status === "ready" || lecture.status === "archived") && (
                    <button className="rounded-lg bg-teal-700 px-3 py-1 text-white" disabled={busy} onClick={() => void act({ action: "publish_lecture", lectureId: lecture.id }, "اتنشرت لمجموعتها ووصل إشعار لطلابها.")}>
                      انشر لمجموعتها
                    </button>
                  )}
                  <span className="rounded-lg bg-amber-50 px-3 py-1 text-sm">كود إعادة التفعيل من المالك بس</span>
                  <button className="rounded-lg border px-3 py-1" disabled={busy} onClick={() => openQuiz(lecture.id, "homework")}>
                    واجب إلكتروني
                  </button>
                  <button className="rounded-lg border px-3 py-1" disabled={busy} onClick={() => openQuiz(lecture.id, "exam")}>
                    امتحان إلكتروني
                  </button>
                  <button className="rounded-lg border px-2 py-1" disabled={busy} onClick={() => void act({ action: "move_lecture", lectureId: lecture.id, direction: "up" }, "ترتيب المحاضرة اتعدّل.")}>↑ قبل</button>
                  <button className="rounded-lg border px-2 py-1" disabled={busy} onClick={() => void act({ action: "move_lecture", lectureId: lecture.id, direction: "down" }, "ترتيب المحاضرة اتعدّل.")}>↓ بعد</button>
                  <select aria-label="انقل المحاضرة لكورس" value={lecture.course_id ?? ""} className="rounded-lg border px-2 py-1" onChange={(e) => void act({ action: "assign_lecture_course", lectureId: lecture.id, courseId: e.target.value }, "المحاضرة اتنقلت للكورس.")}>
                    <option value="">انقل لكورس…</option>
                    {data.courses.filter((course) => course.group_id === lecture.group_id).map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                  </select>
                  <button className="rounded-lg border px-3 py-1 text-red-700" disabled={busy} onClick={() => void act({ action: "delete_lecture", lectureId: lecture.id }, "المحاضرة اتحذفت من العرض.")}>
                    احذف
                  </button>
                </div>
                {(lecture.homework_assessment_id || lecture.exam_assessment_id) && (
                  <p className="mt-1 text-sm">
                    {lecture.homework_assessment_id && "الواجب الإلكتروني مربوط. "}
                    {lecture.exam_assessment_id && "الامتحان الإلكتروني مربوط."}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </SpotlightCard>

      )}
      {data.subscriptionLive && quizLecture && (
        <SpotlightCard>
          <h3 className="font-bold">
            {quizKind === "homework" ? "واجب" : "امتحان"} المحاضرة — كويز إلكتروني
          </h3>
          <p className="text-sm">
            أسئلة اختيارية ومقالية بصور اختيارية، وانت المتحكم في العدد.
            لا صورة ورقة ولا تصحيح AI: الاختياري بيتصحح آليًا والمقالي
            بيوصلك تصححه بنفسك.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold">
              مدة الحل بالدقائق
              <input
                type="number" min={1} max={600} value={quizDurationMinutes}
                onChange={(e) => setQuizDurationMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border p-2" dir="ltr"
              />
            </label>
            <label className="text-sm font-semibold">
              آخر موعد للتسليم
              <input
                type="datetime-local" value={quizDeadline}
                onChange={(e) => setQuizDeadline(e.target.value)}
                className="mt-1 w-full rounded-lg border p-2" dir="ltr"
              />
            </label>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span>عدد الأسئلة: {questions.length}</span>
            <button className="rounded-lg border px-2 py-1" onClick={() => setQuestions([...questions, { prompt: "", type: "mcq", options: ["", ""], correctIndex: 0, points: 1, imagePath: null }])}>+ سؤال</button>
            <button className="rounded-lg border px-2 py-1" disabled={questions.length <= 1} onClick={() => setQuestions(questions.slice(0, -1))}>− سؤال</button>
          </div>
          {questions.map((question, index) => (
            <div key={index} className="mt-3 rounded-xl border p-3">
              <div className="flex flex-wrap gap-2">
                <input
                  value={question.prompt}
                  placeholder={`نص السؤال ${index + 1}`}
                  className="min-w-64 flex-1 rounded-lg border p-2"
                  onChange={(e) => setQuestions(questions.map((q, i) => (i === index ? { ...q, prompt: e.target.value } : q)))}
                />
                <select
                  value={question.type}
                  className="rounded-lg border p-2"
                  onChange={(e) => setQuestions(questions.map((q, i) => (i === index ? { ...q, type: e.target.value as "mcq" | "essay" } : q)))}
                >
                  <option value="mcq">اختياري</option>
                  <option value="essay">مقالي</option>
                </select>
                <input
                  type="number" min={1} max={100} value={question.points}
                  className="w-20 rounded-lg border p-2"
                  onChange={(e) => setQuestions(questions.map((q, i) => (i === index ? { ...q, points: Number(e.target.value) } : q)))}
                />
                <label className="rounded-lg border px-2 py-2">
                  صورة سؤال
                  <input
                    type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                    onChange={async (e) => {
                      const image = e.target.files?.[0];
                      if (!image) return;
                      const form = new FormData();
                      form.set("file", image);
                      form.set("lectureId", quizLecture);
                      form.set("kind", "question_image");
                      const response = await fetch("/api/video/teacher", { method: "PUT", body: form });
                      const body = await response.json().catch(() => ({}));
                      if (!response.ok) { setError(body.error ?? "رفع الصورة فشل."); return; }
                      setQuestions(questions.map((q, i) => (i === index ? { ...q, imagePath: body.imagePath } : q)));
                      setNotice("صورة السؤال اترفعت واتفحصت.");
                    }}
                  />
                </label>
                {question.imagePath && <span>الصورة مربوطة ✓</span>}
              </div>
              {question.type === "mcq" && (
                <div className="mt-2 space-y-1">
                  {question.options.map((option, optionIndex) => (
                    <div key={optionIndex} className="flex items-center gap-2">
                      <input
                        type="radio" name={`correct-${index}`} checked={question.correctIndex === optionIndex}
                        onChange={() => setQuestions(questions.map((q, i) => (i === index ? { ...q, correctIndex: optionIndex } : q)))}
                      />
                      <input
                        value={option} placeholder={`اختيار ${optionIndex + 1}`}
                        className="flex-1 rounded-lg border p-2"
                        onChange={(e) => setQuestions(questions.map((q, i) => i === index ? { ...q, options: q.options.map((o, j) => (j === optionIndex ? e.target.value : o)) } : q))}
                      />
                    </div>
                  ))}
                  {question.options.length < 8 && (
                    <button className="text-sm" onClick={() => setQuestions(questions.map((q, i) => (i === index ? { ...q, options: [...q.options, ""] } : q)))}>
                      + اختيار
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          <button
            className="mt-3 rounded-xl bg-teal-700 px-4 py-2 text-white nz-magic-shine disabled:opacity-50"
            disabled={busy}
            onClick={async () => {
              const body = await act(
                {
                  action: "create_quiz",
                  lectureId: quizLecture,
                  kind: quizKind,
                  questions,
                  durationMinutes: quizDurationMinutes,
                  deadline: quizDeadline ? new Date(quizDeadline).toISOString() : "",
                },
                "الكويز الإلكتروني اتنشر لطلاب المجموعة بالمدة وموعد التسليم."
              );
              if (body) setQuizLecture("");
            }}
          >
            انشر الكويز لطلاب المجموعة
          </button>
        </SpotlightCard>
      )}
    </div>
  );
}
