"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpenCheck,
  CheckCircle2,
  GraduationCap,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  SkipForward,
  Target,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";

/**
 * شرح توضيحي متحرك ~٣١ ثانية: مشهد طالب ومشهد مدرس (لا مالك).
 * الفيديو القديم كان ٢٥٫٧ ثانية عن تصحيح المدرس بس وبلا أدوات تحكم،
 * فده بديله: مشاهد متحركة أصلية بنص مصاحب، وصوت عربي من متصفحك
 * (SpeechSynthesis) إن توفر — مش فيديو مصور ومش صوت مسجل، وبنقول كده.
 * أدوات: تشغيل/إيقاف، كتم، شريط تقدم قابل للسحب، تخطي، إعادة.
 */
const TOTAL = 31;
const STUDENT_END = 15;

const SEGMENTS = [
  {
    scene: "student" as const,
    caption:
      "للطالب: مذاكرتك رحلة منظمة. نظملي يقولك تبدأ بإيه النهاردة، ويعملك كويز على أي درس من بنك أسئلة بإجابات وشرح فوري.",
    speech:
      "للطالب: مذاكرتك رحلة منظمة. نظملي يقول لك تبدأ بإيه النهاردة، ويعمل لك كويز على أي درس، من بنك أسئلة بإجابات وشرح فوري.",
  },
  {
    scene: "student" as const,
    caption: "وكل سؤال تغلط فيه بيرجع لك في وقته لحد ما تتقنه، وخطة مراجعة لحد يوم الامتحان.",
    speech: "وكل سؤال تغلط فيه، بيرجع لك في وقته لحد ما تتقنه، مع خطة مراجعة لحد يوم الامتحان.",
  },
  {
    scene: "teacher" as const,
    caption:
      "للمدرس والسنتر: فصلك كله تحت سيطرتك. ورق طلابك يتصحح سؤال بسؤال، وإنت تعتمد الدرجة قبل ما توصل للطالب.",
    speech:
      "للمدرس والسنتر: فصلك كله تحت سيطرتك. ورق طلابك يتصحح سؤال بسؤال، وإنت تعتمد الدرجة قبل ما توصل للطالب.",
  },
  {
    scene: "teacher" as const,
    caption: "الحضور بالكود، واشتراك الشهر، وتقارير ولي الأمر — كل ده من شاشة واحدة.",
    speech: "الحضور بالكود، واشتراك الشهر، وتقارير ولي الأمر، كل ده من شاشة واحدة.",
  },
];

// حدود كل مقطع بالثواني: طالب ٠–٧٫٥، ٧٫٥–١٥، مدرس ١٥–٢٣، ٢٣–٣١
const BOUNDS = [0, 7.5, STUDENT_END, 23, TOTAL];

function segmentAt(time: number) {
  for (let index = 0; index < SEGMENTS.length; index += 1) {
    if (time < BOUNDS[index + 1]) return index;
  }
  return SEGMENTS.length - 1;
}

function formatTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export default function ExplainerVideo() {
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [voiceState, setVoiceState] = useState<"unknown" | "arabic" | "none">("unknown");
  const timeRef = useRef(0);
  const spokenRef = useRef(-1);
  const mutedRef = useRef(false);
  mutedRef.current = muted;

  const segment = SEGMENTS[segmentAt(time)];
  const ended = time >= TOTAL;
  const isStudent = segment.scene === "student";

  const arabicVoice = useCallback((): SpeechSynthesisVoice | null => {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    return (
      voices.find((voice) => voice.lang.toLowerCase().startsWith("ar-eg")) ??
      voices.find((voice) => voice.lang.toLowerCase().startsWith("ar")) ??
      null
    );
  }, []);

  useEffect(() => {
    if (!("speechSynthesis" in window)) {
      setVoiceState("none");
      return;
    }
    const check = () => setVoiceState(arabicVoice() ? "arabic" : "none");
    check();
    window.speechSynthesis.addEventListener("voiceschanged", check);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", check);
  }, [arabicVoice]);

  const speakSegment = useCallback(
    (index: number) => {
      if (mutedRef.current || !("speechSynthesis" in window)) return;
      const voice = arabicVoice();
      if (!voice) return; // مفيش صوت عربي: النص على الشاشة، ومش هننطق العربي بصوت أجنبي.
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(SEGMENTS[index].speech);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.98;
      window.speechSynthesis.speak(utterance);
      spokenRef.current = index;
    },
    [arabicVoice]
  );

  useEffect(() => {
    if (!playing) return;
    const startedAt = Date.now() - timeRef.current * 1000;
    const timer = window.setInterval(() => {
      const next = Math.min(TOTAL, (Date.now() - startedAt) / 1000);
      timeRef.current = next;
      setTime(next);
      const index = segmentAt(next);
      if (index !== spokenRef.current && next < TOTAL) speakSegment(index);
      if (next >= TOTAL) {
        window.clearInterval(timer);
        setPlaying(false);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [playing, speakSegment]);

  useEffect(
    () => () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    []
  );

  function play() {
    if (ended) {
      timeRef.current = 0;
      setTime(0);
      spokenRef.current = -1;
    }
    setPlaying(true);
    speakSegment(segmentAt(timeRef.current >= TOTAL ? 0 : timeRef.current));
  }

  function pause() {
    setPlaying(false);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    spokenRef.current = -1;
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    if (next) {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      spokenRef.current = -1;
    } else if (playing) {
      speakSegment(segmentAt(timeRef.current));
    }
  }

  function seek(value: number) {
    timeRef.current = value;
    setTime(value);
    spokenRef.current = -1;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (playing && value < TOTAL) speakSegment(segmentAt(value));
    if (value >= TOTAL) setPlaying(false);
  }

  const sceneProgress = isStudent
    ? time / STUDENT_END
    : (time - STUDENT_END) / (TOTAL - STUDENT_END);

  return (
    <div className="overflow-hidden rounded-panel border border-line bg-surface shadow-raised">
      <div
        className="relative aspect-video w-full overflow-hidden text-white"
        style={{
          background: isStudent
            ? "radial-gradient(34rem 18rem at 85% -4rem, rgba(37,99,235,.55), transparent 65%), radial-gradient(26rem 16rem at 8% 115%, rgba(13,148,136,.45), transparent 65%), #0B1F3A"
            : "radial-gradient(34rem 18rem at 85% -4rem, rgba(139,92,246,.5), transparent 65%), radial-gradient(26rem 16rem at 8% 115%, rgba(37,99,235,.45), transparent 65%), #0B1F3A",
        }}
        aria-hidden="true"
      >
        <div key={segment.scene} className="anim-pop flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <span className="anim-float flex size-16 items-center justify-center rounded-[1.2rem] bg-white/10 ring-1 ring-inset ring-white/20 sm:size-20">
            {isStudent ? <GraduationCap size={38} /> : <Users size={38} />}
          </span>
          <p className="text-xl font-extrabold sm:text-2xl">
            {isStudent ? "مذاكرتك رحلة منظمة" : "فصلك كله تحت سيطرتك"}
          </p>
          <div className="relative flex items-center gap-5 sm:gap-8">
            <span className="absolute inset-x-5 top-1/2 -translate-y-1/2 border-t-[3px] border-dotted border-white/25" />
            {(isStudent ? [Target, BookOpenCheck, CheckCircle2] : [BookOpenCheck, QrCode, CheckCircle2]).map(
              (Icon, index) => {
                const active = sceneProgress >= (index + 1) / 3.4;
                return (
                  <span
                    key={index}
                    className={`relative z-10 flex size-11 items-center justify-center rounded-full border-2 transition-colors duration-300 ${
                      active
                        ? "border-teal-300 bg-teal-500 text-white"
                        : "border-white/30 bg-[#0B1F3A] text-white/60"
                    }`}
                  >
                    <Icon size={19} />
                  </span>
                );
              }
            )}
          </div>
          <p className="max-w-md text-xs font-semibold leading-6 text-white/70 sm:text-sm">
            {isStudent
              ? "خطة اليوم · كويز وشرح · مراجعة أخطائك"
              : "تصحيح سؤال بسؤال · حضور بالكود · تقارير ولي الأمر"}
          </p>
        </div>
        <span className="absolute start-3 top-3 rounded-pill bg-white/10 px-3 py-1 text-[11px] font-bold text-white/85">
          {isStudent ? "مشهد الطالب" : "مشهد المدرس"}
        </span>
      </div>

      <p aria-live="polite" className="min-h-[3.5rem] px-4 pt-4 text-center text-body font-semibold leading-8 text-ink sm:px-6">
        {segment.caption}
      </p>

      <div className="flex flex-wrap items-center gap-2 px-4 pb-2 sm:px-6">
        <button
          type="button"
          onClick={playing ? pause : play}
          aria-label={playing ? "إيقاف الشرح مؤقتًا" : ended ? "تشغيل الشرح من الأول" : "تشغيل الشرح"}
          className="btn-primary px-4"
        >
          {playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
          {playing ? "إيقاف" : ended ? "شغّل تاني" : "تشغيل"}
        </button>
        <button
          type="button"
          onClick={toggleMute}
          aria-pressed={muted}
          aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"}
          className="btn-secondary px-3"
        >
          {muted ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
          {muted ? "الصوت مقفول" : "الصوت شغال"}
        </button>
        <button type="button" onClick={() => seek(TOTAL)} className="btn-ghost px-3">
          <SkipForward size={17} aria-hidden="true" />
          تخطي
        </button>
        <button
          type="button"
          onClick={() => {
            seek(0);
            setPlaying(true);
            speakSegment(0);
          }}
          aria-label="إعادة الشرح من الأول"
          className="btn-ghost px-3"
        >
          <RotateCcw size={17} aria-hidden="true" />
          إعادة
        </button>
        <span dir="ltr" className="ms-auto font-latin text-xs font-bold text-ink-muted">
          {formatTime(time)} / {formatTime(TOTAL)}
        </span>
      </div>

      <div className="px-4 pb-4 sm:px-6">
        <label className="sr-only" htmlFor="explainer-progress">
          تقدم الشرح
        </label>
        <input
          id="explainer-progress"
          type="range"
          min={0}
          max={TOTAL}
          step={0.1}
          value={time}
          onChange={(event) => seek(Number(event.target.value))}
          className="w-full accent-[#2563EB]"
        />
        <p className="mt-1 text-center text-xs leading-6 text-ink-muted">
          مشاهد متحركة توضيحية من نظملي، مش فيديو مصور.{" "}
          {voiceState === "arabic"
            ? "الصوت اللي هتسمعه صوت متصفحك العربي."
            : voiceState === "none"
              ? "متصفحك لا يوفر صوتًا عربيًا، فالشرح مكتوب على الشاشة."
              : "الصوت، إن توفر، صوت متصفحك العربي."}
        </p>
      </div>
    </div>
  );
}
