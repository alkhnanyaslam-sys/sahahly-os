"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DemoIcon, DemoLogoMark, type DemoIconName } from "@/components/DemoIcon";
import { subjectStyle } from "@/config/subject-style";
import { BRAND_TOKENS } from "@/config/palette";

/**
 * مشغل شرح المنصة بصوت عربي (نسخة الديمو الأحدث، y-player):
 * مشهدان فقط — أهم مميزات الطالب ثم أهم مميزات المدرس — نحو
 * 39 ثانية، بلا مشهد مالك. أعيد توليد التعليق الصوتي بالاسكربت
 * الكامل مع جملة ختامية لكل مشهد وذيل صامت 0.8 ثانية حتى لا
 * ينتهي أي مشهد فجأة عند آخر كلمة، ويُقدَّم من
 * /api/explainer-audio، ونطق اسم المنصة «نَظمْلِي». التقدم
 * والانتقال بين المشهدين مربوطان بزمن الصوت الفعلي وحدث
 * انتهائه، لا بعدّاد مستقل قد يسبق الصوت ويقطع آخر كلماته. النص المصاحب مكتوب
 * تحت المشغل، والتحكمات: تشغيل/إيقاف، السابق/التالي، تقدم،
 * كتم/تشغيل الصوت، من الأول، تخطي، وفصول المشهدين.
 */
type Scene = {
  tag: string;
  ic: string;
  title: string;
  body: string;
  points: string[];
  say: string;
  audio: string;
  dur: number;
  mock: "student" | "teacher";
};

const SCENES: Scene[] = [
  {
    tag: "أهم مميزات الطالب",
    ic: "grad",
    title: "موادك مفتوحة، ومذاكرتك ماشية بخطة",
    body: "أهم اللي هتستخدمه كل يوم كطالب، من غير لف ودوران.",
    points: [
      "كل موادك مفتوحة حسب صفك ونظامك وشعبتك",
      "بنك أسئلة واختبارات مصنفة",
      "مراجعة أخطاء وخطة مذاكرة واضحة",
      "مساعد مذاكرة مصري على قد منهجك",
    ],
    say: "للطالب: نظملي بيفتح كل موادك تلقائيًا حسب صفك ونظامك وشعبتك. هتذاكر من بنك أسئلة وتعمل اختبارات، وتراجع أخطاءك بخطة مذاكرة واضحة، ومساعد مصري يشرح لك على قد منهجك، وكل خطوة محسوبة لحد يوم الامتحان.",
    audio: "/api/explainer-audio/student",
    dur: 19.58,
    mock: "student",
  },
  {
    tag: "أهم مميزات المدرس",
    ic: "users",
    title: "فصلك كله تحت سيطرتك من مكان واحد",
    body: "أهم أدوات المدرس اليومية، من المجموعة لحد التقرير والعمولة.",
    points: [
      "مجموعات ورابط انضمام لكل مجموعة",
      "حضور QR ومتابعة غياب",
      "تقييمات وتصحيح كتابة اليد",
      "تقارير واتساب جاهزة",
      "برومو خاص بيك وعمولة على طلابك",
    ],
    say: "وللمدرس: هتدير مجموعاتك وتبعت رابط انضمام لكل مجموعة، وتسجل الحضور بالكيو آر، وتعمل تقييمات وتصحح كتابة اليد، وتبعت تقارير واتساب، وتشارك البرومو بتاعك وتكسب عمولة، وفصلك كله تحت سيطرتك من مكان واحد.",
    audio: "/api/explainer-audio/teacher",
    dur: 19.10,
    mock: "teacher",
  },
];

const TOTAL_SEC = SCENES.reduce((a, x) => a + x.dur, 0);
export const PLAY_EXPLAINER_EVENT = "nazemly:play-explainer";

function sceneStart(i: number) {
  return SCENES.slice(0, i).reduce((a, x) => a + x.dur, 0);
}
function sceneAt(sec: number) {
  let t = 0;
  for (let k = 0; k < SCENES.length; k++) {
    if (sec < t + SCENES[k].dur) return k;
    t += SCENES[k].dur;
  }
  return SCENES.length - 1;
}
function fmt(sec: number) {
  const s = Math.max(0, Math.min(TOTAL_SEC, Math.round(sec)));
  return `0:${s < 10 ? "0" : ""}${s}`;
}

function Mock({ kind }: { kind: Scene["mock"] }) {
  if (kind === "student") {
    const rows = (
      [
        ["الفيزياء", 68],
        ["الكيمياء", 54],
        ["الأحياء", 81],
      ] as Array<[string, number]>
    ).map(([name, pct]) => {
      const style = subjectStyle(name);
      return [name, pct, style.color, style.icon] as [string, number, string, DemoIconName];
    });
    return (
      <div className="nz-mock" aria-hidden="true">
        <div className="nz-ym-head">
          <DemoLogoMark size={30} /> لوحة الطالب{" "}
          <span className="nz-pill nz-green" style={{ marginInlineStart: "auto" }}>
            كل المواد مفتوحة
          </span>
        </div>
        {rows.map(([name, pct, color, ic]) => (
          <div className="nz-ym-row" key={name}>
            <span className="nz-ym-ic" style={{ background: "#eef4ff", color }}>
              <DemoIcon name={ic as DemoIconName} />
            </span>
            <span style={{ flex: 1 }}>
              <b>{name}</b>
              <span className="nz-bar">
                <i style={{ width: `${pct}%`, background: color }} />
              </span>
            </span>
            <span className="nz-ym-end nz-num">{pct}٪</span>
          </div>
        ))}
        <div className="nz-ym-row">
          <span className="nz-ym-ic" style={{ background: "#fdf3e0", color: "#92600d" }}>
            <DemoIcon name="flame" />
          </span>
          <b>سلسلة مذاكرة 6 أيام</b>
          <span className="nz-ym-end">كمّل يا بطل</span>
        </div>
      </div>
    );
  }
  if (kind === "teacher") {
    const rows: Array<[string, string, string, string]> = [
      ["فيزياء — تالتة (أ)", "42 طالب", subjectStyle("الفيزياء").color, "users"],
      ["حضور النهاردة", "40 حاضر • 2 غايب", BRAND_TOKENS.teal, "qr"],
      ["تصحيح كتابة اليد", "4 أوراق بانتظارك", BRAND_TOKENS.violet, "pen"],
    ];
    return (
      <div className="nz-mock" aria-hidden="true">
        <div className="nz-ym-head">
          <DemoLogoMark size={30} /> لوحة المدرس{" "}
          <span className="nz-pill nz-violet" style={{ marginInlineStart: "auto" }}>
            144 طالب
          </span>
        </div>
        {rows.map(([name, sub, color, ic]) => (
          <div className="nz-ym-row" key={name}>
            <span className="nz-ym-ic" style={{ background: "#eef4ff", color }}>
              <DemoIcon name={ic as DemoIconName} />
            </span>
            <span>
              <b>{name}</b>
              <br />
              <span className="nz-small nz-muted">{sub}</span>
            </span>
          </div>
        ))}
        <div className="nz-ym-row">
          <span className="nz-ym-ic" style={{ background: "#e6f5ec", color: "#14663a" }}>
            <DemoIcon name="link" />
          </span>
          <b>رابط انضمام المجموعة جاهز للإرسال</b>
        </div>
      </div>
    );
  }
  return null;
}

/** زر «شاهد أهم المميزات بصوت عربي» الأخضر المصمت في هيرو الديمو. */
export function WatchExplainerButton() {
  return (
    <button
      type="button"
      className="nz-btn nz-teal"
      onClick={() => {
        document
          .getElementById("y-player")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
        window.dispatchEvent(new Event(PLAY_EXPLAINER_EVENT));
      }}
    >
      <DemoIcon name="play" /> شاهد أهم المميزات بصوت عربي
    </button>
  );
}

export default function Explainer24() {
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(false);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const [seekNonce, setSeekNonce] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scene = sceneAt(elapsed);
  const s = SCENES[scene];

  const setPlayingState = useCallback(
    (on: boolean) => {
      if (on && done) {
        setElapsed(0);
        setDone(false);
        setSeekNonce((n) => n + 1);
      }
      if (on) setStarted(true);
      setPlaying(on);
    },
    [done]
  );

  // مزامنة الصوت العربي الحقيقي مع المشهد والموضع والكتم.
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    a.muted = muted;
    const offset = Math.max(
      0,
      Math.min(s.dur - 0.05, elapsed - sceneStart(scene))
    );
    try {
      if (Math.abs((a.currentTime || 0) - offset) > 0.4) a.currentTime = offset;
    } catch {
      // الصوت يكمل من موضعه لو المتصفح رفض القفز.
    }
    if (playing) {
      const pr = a.play();
      if (pr && pr.catch) pr.catch(() => {});
    } else {
      a.pause();
    }
    // elapsed مقصود بره الاعتماديات: المزامنة عند المشهد/التشغيل/الكتم/القفز بس.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, scene, muted, seekNonce]);

  // التقدم من زمن الصوت الفعلي: لو الصوت اتأخر في التحميل أو
  // وقف لحظة، المشهد والشريط يقفوا معاه بدل ما يسبقوه ويقطعوا
  // آخر كلمات الجملة.
  const onAudioTime = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    setElapsed(sceneStart(scene) + Math.min(s.dur, a.currentTime || 0));
  }, [scene, s.dur]);

  const onAudioEnded = useCallback(() => {
    if (scene < SCENES.length - 1) {
      setElapsed(sceneStart(scene + 1));
      setSeekNonce((n) => n + 1);
    } else {
      setElapsed(TOTAL_SEC);
      setPlaying(false);
      setDone(true);
    }
  }, [scene]);

  useEffect(() => {
    const onPlay = () => setPlayingState(true);
    window.addEventListener(PLAY_EXPLAINER_EVENT, onPlay);
    return () => window.removeEventListener(PLAY_EXPLAINER_EVENT, onPlay);
  }, [setPlayingState]);

  const go = (sec: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_SEC - 0.01, sec));
    setElapsed(clamped);
    setDone(false);
    setSeekNonce((n) => n + 1);
  };

  return (
    <section className="nz-player" id="y-player" aria-label="شرح توضيحي بصوت عربي لأهم مميزات الطالب والمدرس">
      <div className="nz-player-head">
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2>
            <DemoIcon name="play" /> أهم مميزات نظملي للطالب والمدرس
          </h2>
          <p>
            شرح توضيحي قصير بصوت عربي، عن أهم المميزات بس للطالب والمدرس.
            النص مكتوب تحت المشغل لو مشغل من غير صوت، وتقدر تتخطاه وتدخل
            على طول.
          </p>
        </div>
      </div>
      <div
        className={`nz-stage${playing ? "" : " nz-stage-idle"}`}
        tabIndex={0}
        role="region"
        aria-label="مشغل الشرح التوضيحي. مسافة للتشغيل أو الإيقاف"
        onKeyDown={(event) => {
          if (event.code === "Space" && event.target === event.currentTarget) {
            event.preventDefault();
            setPlayingState(!playing);
          }
        }}
      >
        <div className="nz-scene">
          <div>
            <span className="nz-kicker">
              <DemoIcon name={s.ic as DemoIconName} />{` ${s.tag} — مشهد ${scene + 1} من ${SCENES.length}`}
            </span>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            <ul className="nz-points">
              {s.points.map((point) => (
                <li key={point}>
                  <DemoIcon name="check" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
          <Mock kind={s.mock} />
        </div>
        {!playing ? (
          <button
            type="button"
            className="nz-play-overlay"
            aria-label={done ? "إعادة تشغيل الشرح" : "تشغيل الشرح"}
            onClick={() => setPlayingState(true)}
          >
            <span>
              <span className="nz-play-big">
                <DemoIcon name={done ? "restart" : "play"} />
              </span>
              <b>
                {done
                  ? "خلص الشرح — شوفه تاني أو ابدأ دلوقتي"
                  : started
                    ? "كمّل الشرح"
                    : `شغّل الشرح بصوت عربي — ${Math.round(TOTAL_SEC)} ثانية`}
              </b>
            </span>
          </button>
        ) : null}
      </div>
      <audio ref={audioRef} preload="auto" src={s.audio} onTimeUpdate={onAudioTime} onEnded={onAudioEnded} />
      <p className="nz-caption" aria-live="polite">
        {s.say}
      </p>
      <div className="nz-controls">
        <button
          type="button"
          className="nz-btn nz-sm"
          aria-label={playing ? "إيقاف الشرح مؤقتًا" : "تشغيل الشرح"}
          onClick={() => setPlayingState(!playing)}
        >
          <DemoIcon name={playing ? "clock" : "play"} />{" "}
          {playing ? "إيقاف مؤقت" : "تشغيل"}
        </button>
        <button
          type="button"
          className="nz-ghost-btn"
          aria-label="المشهد السابق"
          onClick={() => go(sceneStart(Math.max(0, scene - 1)))}
        >
          السابق
        </button>
        <button
          type="button"
          className="nz-ghost-btn"
          aria-label="المشهد التالي"
          onClick={() => go(sceneStart(Math.min(SCENES.length - 1, scene + 1)))}
        >
          التالي
        </button>
        <input
          className="nz-seek"
          type="range"
          min={0}
          max={TOTAL_SEC}
          step={0.25}
          value={elapsed}
          aria-label="شريط تقدم الشرح"
          onChange={(event) => go(Number(event.target.value))}
        />
        <span className="nz-time nz-num" dir="ltr">
          {`${fmt(elapsed)} / ${fmt(TOTAL_SEC)}`}
        </span>
        <button
          type="button"
          className="nz-ghost-btn"
          aria-pressed={!muted}
          onClick={() => setMuted(!muted)}
        >
          <DemoIcon name="bell" /> {muted ? "تشغيل الصوت العربي" : "كتم الصوت"}
        </button>
        <button
          type="button"
          className="nz-ghost-btn"
          aria-label="إعادة الشرح من الأول"
          onClick={() => {
            go(0);
            setPlayingState(true);
          }}
        >
          <DemoIcon name="restart" /> من الأول
        </button>
      </div>
      <div className="nz-chapters" role="group" aria-label="مشاهد الشرح">
        {SCENES.map((item, i) => (
          <button
            key={item.tag}
            type="button"
            className={i === scene ? "nz-on" : undefined}
            aria-pressed={i === scene}
            onClick={() => go(sceneStart(i))}
          >
            {item.tag}
          </button>
        ))}
      </div>
    </section>
  );
}
