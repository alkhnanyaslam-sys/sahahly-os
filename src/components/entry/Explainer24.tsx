"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DemoIcon, DemoLogoMark } from "@/components/entry/DemoArt";

/**
 * مشغل شرح الديمو v10 حرفيًا (y-player + Y_SCENES في index.html):
 * «شوف نظملي في 24 ثانية»، 4 مشاهد × 6 ثوانٍ بنفس النصوص
 * والموكابات والتحكمات (تشغيل/إيقاف مؤقت، السابق/التالي، شريط
 * تقدم، وقت، تعليق صوتي عربي اختياري، من الأول، فصول المشاهد،
 * وزرا ابدأ كطالب/كمدرس). الفرق الوحيد: نص التعريف ما بيقولش
 * «شاشات الديمو/محاكاة» لأن دي المنصة الحقيقية، وزرا البدء
 * بيروحوا لمسارات إنشاء الحساب الحقيقية.
 */
type Scene = {
  tag: string;
  ic: string;
  title: string;
  body: string;
  points: string[];
  say: string;
  mock: "student" | "teacher" | "owner" | "start";
};

const SCENES: Scene[] = [
  {
    tag: "رحلة الطالب",
    ic: "grad",
    title: "كل موادك مفتوحة، وطريقك مرسوم خطوة بخطوة",
    body: "الطالب بيحدد صفه ونظامه وشعبته مرة واحدة، فتفتح كل مواده تلقائيًا من غير اختيار مادة مادة.",
    points: [
      "بنك أسئلة مصنف بالدرس والمستوى",
      "شرح بعد كل إجابة ومراجعة أخطاء",
      "مساعد مصري متظبط على صفك ومنهجك",
    ],
    say: "أهلًا بيك في نظملي. الطالب بيحدد صفه ونظامه وشعبته مرة واحدة، فتفتح كل مواده تلقائيًا، ويذاكر من بنك أسئلة مصنف مع شرح ومراجعة أخطاء ومساعد مصري.",
    mock: "student",
  },
  {
    tag: "رحلة المدرس",
    ic: "users",
    title: "فصلك كله تحت سيطرتك من لوحة واحدة",
    body: "المجموعات والحضور والتقييمات والتصحيح والتقارير في مكان واحد، ورابط انضمام لكل مجموعة.",
    points: [
      "رابط وQR انضمام لكل مجموعة",
      "حضور ومتابعة غياب وتقارير جاهزة",
      "كود برومو خاص بيك تشاركه مع طلابك",
    ],
    say: "المدرس بيدير مجموعاته وحضوره وتقييماته وتصحيحه من لوحة واحدة، وبيبعت رابط انضمام كل مجموعة للطلاب، وكود البرومو الخاص بيه بيشاركه هو مع طلابه.",
    mock: "teacher",
  },
  {
    tag: "رحلة المالك",
    ic: "crown",
    title: "تحكم كامل في المنصة من مكان واحد",
    body: "إشعارات وإعلانات للطلاب أو المدرسين أو الكل، وإدارة حسابات وباقات وأسئلة وجودة.",
    points: [
      "إعلان في المنصة في أي وقت بمعاينة حية",
      "اعتماد تفعيل الاشتراكات عبر واتساب",
      "قياس زيارات الديمو ومعدلات التحويل",
    ],
    say: "المالك بيتحكم في المنصة كلها: إشعارات وإعلانات للطلاب أو المدرسين أو الكل، واعتماد الاشتراكات، ومتابعة الجودة وقياس زيارات الديمو.",
    mock: "owner",
  },
  {
    tag: "ابدأ دلوقتي",
    ic: "bolt",
    title: "جرّب بنفسك — طالب أو مدرس في دقائق",
    body: "إنشاء حساب، كود تحقق، تعيين كلمة سر، وبعدها منصتك جاهزة. وجلستك بتتحفظ على جهازك.",
    points: [
      "دخول بجوجل مع كود تحقق برضه",
      "تثبيت على الشاشة الرئيسية كتطبيق",
      "دعم واتساب وبريد في مواعيد واضحة",
    ],
    say: "جرّب بنفسك دلوقتي كطالب أو كمدرس. إنشاء الحساب سريع، والدخول بجوجل مع كود تحقق، وتقدر تثبت نظملي على شاشتك الرئيسية.",
    mock: "start",
  },
];

const SCENE_SEC = 6;
const TOTAL_SEC = SCENES.length * SCENE_SEC;
export const PLAY_EXPLAINER_EVENT = "nazemly:play-explainer";

function fmt(sec: number) {
  const s = Math.max(0, Math.min(TOTAL_SEC, Math.round(sec)));
  return `0:${s < 10 ? "0" : ""}${s}`;
}

function Mock({ kind }: { kind: Scene["mock"] }) {
  if (kind === "student") {
    const rows: Array<[string, number, string, string]> = [
      ["الفيزياء", 68, "#2563eb", "atom"],
      ["الكيمياء", 54, "#0aa88f", "flask"],
      ["الأحياء", 81, "#22a35c", "dna"],
    ];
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
              <DemoIcon name={ic} />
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
      ["فيزياء — تالتة (أ)", "42 طالب", "#2563eb", "users"],
      ["حضور النهاردة", "40 حاضر • 2 غايب", "#0aa88f", "qr"],
      ["تصحيح كتابة اليد", "4 أوراق بانتظارك", "#7c6ce8", "pen"],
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
              <DemoIcon name={ic} />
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
  if (kind === "owner") {
    const rows: Array<[string, string, string]> = [
      ["إشعار للطلاب والمدرسين", "bell", "#0aa88f"],
      ["إعلان في المنصة", "spark", "#f2a93b"],
      ["اعتماد تفعيل واتساب", "wallet", "#2563eb"],
      ["قياس زيارات الديمو", "bars", "#7c6ce8"],
    ];
    return (
      <div className="nz-mock" aria-hidden="true">
        <div className="nz-ym-head">
          <DemoLogoMark size={30} /> لوحة المالك{" "}
          <span className="nz-pill nz-blue" style={{ marginInlineStart: "auto" }}>
            تحكم كامل
          </span>
        </div>
        {rows.map(([name, ic, color]) => (
          <div className="nz-ym-row" key={name}>
            <span className="nz-ym-ic" style={{ background: "#eef4ff", color }}>
              <DemoIcon name={ic} />
            </span>
            <b>{name}</b>
            <span className="nz-ym-end" style={{ color: "#22a35c" }}>
              ✓
            </span>
          </div>
        ))}
      </div>
    );
  }
  const rows: Array<[string, string]> = [
    ["إنشاء حساب وكود تحقق", "mail"],
    ["تعيين كلمة سر", "lock"],
    ["كل موادك أو مجموعاتك جاهزة", "check"],
    ["تثبيت على الشاشة الرئيسية", "download"],
  ];
  return (
    <div className="nz-mock" aria-hidden="true">
      <div className="nz-ym-head">
        <DemoLogoMark size={30} /> ابدأ في دقائق
      </div>
      {rows.map(([name, ic], i) => (
        <div className="nz-ym-row" key={name}>
          <span className="nz-ym-ic" style={{ background: "#e3f6f1", color: "#07856f" }}>
            <DemoIcon name={ic} />
          </span>
          <b>
            {i + 1}. {name}
          </b>
        </div>
      ))}
    </div>
  );
}

/** زر «شاهد الشرح 24 ثانية» الأخضر المصمت في هيرو الديمو (y-intro-extra). */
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
      <DemoIcon name="play" /> شاهد الشرح 24 ثانية
    </button>
  );
}

export default function Explainer24() {
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(true);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const scene = Math.min(SCENES.length - 1, Math.floor(elapsed / SCENE_SEC));
  const prevSceneRef = useRef(scene);
  const stateRef = useRef({ playing, muted, scene });
  stateRef.current = { playing, muted, scene };

  const stopSpeech = useCallback(() => {
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch {
      // الصوت اختياري.
    }
  }, []);

  const speak = useCallback((index: number) => {
    const { playing: isPlaying, muted: isMuted } = stateRef.current;
    if (isMuted || !isPlaying || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(SCENES[index].say);
      u.lang = "ar-EG";
      u.rate = 1.02;
      const ar = (window.speechSynthesis.getVoices() || []).filter((v) =>
        /^ar/i.test(v.lang)
      )[0];
      if (ar) u.voice = ar;
      window.speechSynthesis.speak(u);
    } catch {
      // الصوت اختياري.
    }
  }, []);

  const setPlayingState = useCallback(
    (on: boolean) => {
      if (on && done) {
        setElapsed(0);
        setDone(false);
        prevSceneRef.current = 0;
      }
      if (on) setStarted(true);
      setPlaying(on);
      if (!on) stopSpeech();
    },
    [done, stopSpeech]
  );

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 0.25;
        if (next >= TOTAL_SEC) {
          window.clearInterval(timer);
          setPlaying(false);
          setDone(true);
          stopSpeech();
          return TOTAL_SEC;
        }
        return next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [playing, stopSpeech]);

  useEffect(() => {
    if (scene !== prevSceneRef.current) {
      prevSceneRef.current = scene;
      speak(scene);
    }
  }, [scene, speak]);

  useEffect(() => {
    const onPlay = () => setPlayingState(true);
    window.addEventListener(PLAY_EXPLAINER_EVENT, onPlay);
    return () => {
      window.removeEventListener(PLAY_EXPLAINER_EVENT, onPlay);
      stopSpeech();
    };
  }, [setPlayingState, stopSpeech]);

  const go = (sec: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_SEC - 0.01, sec));
    setElapsed(clamped);
    setDone(false);
    prevSceneRef.current = Math.min(
      SCENES.length - 1,
      Math.floor(clamped / SCENE_SEC)
    );
  };

  const s = SCENES[scene];

  return (
    <section className="nz-player" id="y-player" aria-label="شرح تفاعلي قصير للمنصة">
      <div className="nz-player-head">
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2>
            <DemoIcon name="play" /> شوف نظملي في 24 ثانية
          </h2>
          <p>
            عرض شرح تفاعلي قصير من شاشات المنصة نفسها — دي محاكاة متحركة
            واضحة، مش فيديو مصوّر. تقدر تتخطاه وتدخل على طول في أي وقت.
          </p>
        </div>
        <a className="nz-ghost-btn" href="#choose">
          تخطي الشرح
        </a>
      </div>
      <div
        className="nz-stage"
        tabIndex={0}
        role="region"
        aria-label="مشغل الشرح التفاعلي. مسافة للتشغيل أو الإيقاف"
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
              <DemoIcon name={s.ic} />{` ${s.tag} — مشهد ${scene + 1} من ${SCENES.length}`}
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
                    : "شغّل الشرح — 24 ثانية"}
              </b>
            </span>
          </button>
        ) : null}
      </div>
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
          onClick={() => go(Math.max(0, (scene - 1) * SCENE_SEC))}
        >
          السابق
        </button>
        <button
          type="button"
          className="nz-ghost-btn"
          aria-label="المشهد التالي"
          onClick={() => go(Math.min(TOTAL_SEC - 0.01, (scene + 1) * SCENE_SEC))}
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
          onClick={() => {
            const next = !muted;
            setMuted(next);
            stateRef.current.muted = next;
            if (next) stopSpeech();
            else speak(scene);
          }}
        >
          <DemoIcon name="bell" /> {muted ? "تشغيل التعليق الصوتي" : "كتم الصوت"}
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
            onClick={() => go(i * SCENE_SEC)}
          >
            {item.tag}
          </button>
        ))}
        <Link href="/student/signup">ابدأ كطالب</Link>
        <Link href="/signup">ابدأ كمدرس</Link>
      </div>
    </section>
  );
}
