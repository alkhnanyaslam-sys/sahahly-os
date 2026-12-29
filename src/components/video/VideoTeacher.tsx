"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CompressionSteps, MagicStat, SpotlightCard, VideoHero, VideoMarquee, type CompressionStage } from "./VideoMagic";

/**
 * قسم الفيديو للمدرس: تفعيل بالاتفاق، مقاعد، رفع ببوابة ضغط وفحص
 * (720p واضحة بصوت نقي وحجم أصغر، معاينة وحجم قبل/بعد)، نشر
 * لمجموعة واحدة، واجب/امتحان كويز إلكتروني، أكواد إعادة تفعيل،
 * وتحليل مشاهدة لكل طالب.
 */

interface Lecture {
  id: string;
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
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [groupId, setGroupId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [probe, setProbe] = useState<Probe | null>(null);
  const [compressedFile, setCompressedFile] = useState<File | null>(null);
  const [compressedProbe, setCompressedProbe] = useState<Probe | null>(null);
  const [compressPct, setCompressPct] = useState<number | null>(null);
  const [seatStudent, setSeatStudent] = useState("");
  const [extraSeats, setExtraSeats] = useState(10);
  const [quizLecture, setQuizLecture] = useState("");
  const [quizKind, setQuizKind] = useState<"homework" | "exam">("homework");
  const [questions, setQuestions] = useState<
    { prompt: string; type: "mcq" | "essay"; options: string[]; correctIndex: number; points: number; imagePath: string | null }[]
  >([{ prompt: "", type: "mcq", options: ["", ""], correctIndex: 0, points: 1, imagePath: null }]);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const compressedPreviewRef = useRef<HTMLVideoElement | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/video/teacher");
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "مقدرناش نقرأ قسم الفيديو.");
      return;
    }
    setData(body as Overview);
    if (!groupId && body.groups?.[0]) setGroupId(body.groups[0].id);
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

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
    if (!uploadFile || !uploadProbe || !groupId || title.trim().length < 2) {
      setError("اكتب عنوان واختار مجموعة واحدة وملف فيديو.");
      return;
    }
    const body = await act(
      {
        action: "create_lecture",
        groupId,
        title: title.trim(),
        probe: {
          ...uploadProbe,
          originalSizeBytes: file?.size ?? uploadProbe.sizeBytes,
          compressedInBrowser: Boolean(compressedFile),
        },
      },
      "المحاضرة اتسجلت وعدّت بوابة الضغط والفحص."
    );
    if (!body) return;
    if (body.uploadUrl) {
      setBusy(true);
      try {
        const put = await fetch(body.uploadUrl, {
          method: "PUT",
          body: uploadFile,
          headers: { "content-type": uploadFile.type || "video/mp4" },
        });
        if (!put.ok) throw new Error("الرفع للتخزين فشل. جرّب تاني.");
        await act(
          { action: "complete_upload", lectureId: body.lecture.id },
          "الفيديو اترفع واتفحص وبقى جاهز للنشر لمجموعته."
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "الرفع فشل.");
      } finally {
        setBusy(false);
      }
    } else if (body.message) {
      setNotice(body.message);
    }
  }

  if (!data) return <p className="p-4">{error || "بنحمّل قسم الفيديو…"}</p>;
  const { settings, subscription } = data;
  const price = settings.launch_offer ? settings.base_price : settings.list_price;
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

      <VideoHero eyebrow="قسم منفصل • حماية وتحليل ومتابعة" title="قسم الفيديو والمتابعة" glow="للاحترافية فقط">
        <p>
          عرض الإطلاق: <strong>{price} جنيه/شهر</strong>
          {settings.launch_offer && (
            <> بدل <s>{settings.list_price}</s></>
          )}
          . التفعيل بالاتفاق على عدد الفيديوهات في الشهر وعدد المقاعد اللي
          تشتريها الأول وتزوّدها ({settings.extra_seat_price} جنيه للطالب
          الزيادة) — مش مفتوح. كل طالب {settings.views_per_lecture} مرات
          مشاهدة والخروج بيستهلك مرة، وإعادة التفعيل {settings.reactivation_price}{" "}
          جنيه بكود مرة واحدة بيطلعه المالك بس وفلوسه للمالك، ونسبتك الاختيارية {settings.teacher_reactivation_share_pct}٪ بيحددها المالك. المحاضرة لمجموعة واحدة، وبتتحذف بعد{" "}
          {settings.retention_days} يوم.
        </p>
        {!data.storageConfigured && (
          <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900">
            تخزين Cloudflare R2 لسه مش مربوط بمفاتيح: القسم والصلاحيات
            والتحليل جاهزين، والرفع والتشغيل هيفتحوا أول ما المفاتيح تتحط،
            من غير أي كسر في المنصة.
          </p>
        )}
        {!data.isPro && (
          <p className="mt-2 font-semibold text-red-700">
            باقتك الحالية مش احترافية، فالقسم مقفول لحد ما ترقّي.
          </p>
        )}
        {!subscription && data.isPro && (
          <button
            className="mt-3 rounded-xl bg-teal-700 px-4 py-2 text-white nz-magic-shine disabled:opacity-50"
            disabled={busy}
            onClick={() => void act({ action: "request_activation", quantity: 4 }, "طلب التفعيل اتسجل. كمّل الاتفاق والدفع على واتساب المنصة والمالك هيفعّلك.")}
          >
            اطلب تفعيل قسم الفيديو ({price} جنيه)
          </button>
        )}
        {subscription && (
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <div>الحالة: <strong>{subscription.status === "active" ? "نشط" : subscription.status === "pending" ? "قيد الاعتماد" : subscription.status}</strong></div>
            <div>فيديوهات الشهر: <strong>{data.videosThisMonth}/{subscription.agreed_videos_per_month}</strong></div>
            <div>المقاعد: <strong>{data.seatsUsed}/{subscription.agreed_seats}</strong></div>
            <div>ينتهي: <strong>{subscription.ends_at ? new Date(subscription.ends_at).toLocaleDateString("ar-EG") : "—"}</strong></div>
          </div>
        )}
        {subscription && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label>
              مقاعد زيادة
              <input type="number" min={1} value={extraSeats} onChange={(e) => setExtraSeats(Number(e.target.value))} className="mx-2 w-24 rounded-lg border p-2" />
            </label>
            <span>= {extraSeats * settings.extra_seat_price} جنيه</span>
            <button className="rounded-xl border px-3 py-2" disabled={busy} onClick={() => void act({ action: "request_seats", quantity: extraSeats }, "طلب المقاعد اتسجل. كمّل الدفع على واتساب والمالك هيعتمده.")}>
              اطلب مقاعد
            </button>
            <button className="rounded-xl border px-3 py-2" disabled={busy} onClick={() => void act({ action: "request_videos", quantity: 1 }, "طلب فيديو زيادة اتسجل للمالك.")}>
              اطلب فيديو زيادة
            </button>
          </div>
        )}
      </VideoHero>
      <VideoMarquee items={["بوابة ضغط وفحص قبل النشر","محاضرة لمجموعة واحدة بس","علامة هادية باسم كل طالب","مرتا مشاهدة والخروج يستهلك مرة","واجب وامتحان كويز إلكتروني","تحليل مشاهدة لكل طالب","كود إعادة تفعيل مرة واحدة","المحاضرة شهر وتتحذف"]} />
      {subscription && (
        <div className="nz-video-stats">
          <MagicStat label="فيديوهات الشهر المستخدمة" value={data.videosThisMonth} pct={videoPct} />
          <MagicStat label="مقاعد مشغولة" value={data.seatsUsed} pct={seatPct} />
          <MagicStat label="محاضرات مسجلة" value={data.lectures.length} />
          <MagicStat label="سعر الإطلاق شهريًا" value={price} suffix=" جنيه" />
          <MagicStat label="عمولتك من إعادة التفعيل" value={data.reactivationEarnings.teacherCommission} suffix=" جنيه" />
        </div>
      )}

      {data.subscriptionLive && (
        <>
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
            <h3 className="font-bold">رفع محاضرة لمجموعة واحدة</h3>
            <p className="text-sm">
              بوابة الضغط والفحص قبل Cloud: 720p واضحة بصوت نقي (1.6Mbps +
              96kbps) وحجم أصغر. اختار الملف وشوف الحجم قبل/بعد والمعاينة،
              واضغط في المتصفح لو الملف خام أو كبير.
            </p>
            <CompressionSteps stage={compressionStage} pct={compressPct} detail={compressedProbe ? `اتضغطت من ${mb(probe?.sizeBytes)} إلى ${mb(compressedProbe.sizeBytes)} بجودة 720p.` : probe ? `الحجم الحالي ${mb(probe.sizeBytes)}، والتقدير بعد الضغط ${mb(estimated)}.` : "اختار محاضرة ومجموعة واحدة، والبوابة هتفحص وتضغط قبل النشر."} />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان المحاضرة" className="rounded-lg border p-2" />
              <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="rounded-lg border p-2">
                <option value="">المجموعة (واحدة بس)</option>
                {data.groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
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

      <SpotlightCard>
        <h3 className="font-bold">محاضراتك وتحليل المشاهدة</h3>
        {data.lectures.length === 0 && <p>لسه مفيش محاضرات.</p>}
        <ul className="space-y-3">
          {data.lectures.map((lecture) => {
            const stats = data.analytics.find((a) => a.lectureId === lecture.id);
            return (
              <li key={lecture.id} className="nz-video-lecture nz-magic-spot rounded-xl border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{lecture.title}</strong>
                  <span>{lecture.status === "published" ? "منشورة" : lecture.status === "ready" ? "جاهزة" : lecture.status === "pending_provider" ? "بانتظار ربط التخزين" : lecture.status}</span>
                </div>
                <p className="text-sm">
                  الحجم قبل {mb(lecture.original_size_bytes)} / بعد {mb(lecture.compressed_size_bytes)}
                  {lecture.expires_at && ` — تتحذف ${new Date(lecture.expires_at).toLocaleDateString("ar-EG")}`}
                  {stats && ` — شاهد ${stats.viewers} طالب، ${stats.sessions} جلسة، متوسط إكمال ${stats.avgCompletionPct}%، خلّصوا مراتهم ${stats.exhausted}`}
                </p>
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
                  <button className="rounded-lg border px-3 py-1" disabled={busy} onClick={() => { setQuizLecture(lecture.id); setQuizKind("homework"); }}>
                    واجب إلكتروني
                  </button>
                  <button className="rounded-lg border px-3 py-1" disabled={busy} onClick={() => { setQuizLecture(lecture.id); setQuizKind("exam"); }}>
                    امتحان إلكتروني
                  </button>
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

      {quizLecture && (
        <SpotlightCard>
          <h3 className="font-bold">
            {quizKind === "homework" ? "واجب" : "امتحان"} المحاضرة — كويز إلكتروني
          </h3>
          <p className="text-sm">
            أسئلة اختيارية ومقالية بصور اختيارية، وانت المتحكم في العدد.
            لا صورة ورقة ولا تصحيح AI: الاختياري بيتصحح آليًا والمقالي
            بيوصلك تصححه بنفسك.
          </p>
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
                { action: "create_quiz", lectureId: quizLecture, kind: quizKind, questions },
                "الكويز الإلكتروني اتعمل واتربط بالمحاضرة."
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
