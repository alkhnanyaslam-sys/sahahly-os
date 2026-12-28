"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * كود حضور الطالب المتجدد: QR بيتغيّر كل 15 ثانية، فصورة الكود
 * ما تنفعش بعد ثواني. التوكن بييجي من الخادم لحساب الطالب نفسه
 * بس، والعدّاد متزامن مع نهاية نافذة الخادم مش ساعة الجهاز.
 */

interface AttendanceCode {
  student_id: string;
  teacher_name: string | null;
  token: string;
}

interface AttendanceQrResponse {
  ok: boolean;
  linked: boolean;
  window_seconds: number;
  server_now: number;
  window_ends_at: number;
  codes: AttendanceCode[];
}

type State =
  | { kind: "loading" }
  | { kind: "unlinked" }
  | { kind: "error"; message: string }
  | { kind: "ready"; codes: AttendanceCode[] };

export default function AttendanceQrCard() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [selected, setSelected] = useState(0);
  const [qrSrc, setQrSrc] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(15);
  const [windowSeconds, setWindowSeconds] = useState(15);
  // فرق ساعة الجهاز عن الخادم + لحظة نهاية النافذة بساعة الخادم.
  const syncRef = useRef<{ offsetMs: number; endsAt: number } | null>(null);
  const fetchingRef = useRef(false);

  const refresh = useCallback(async () => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const response = await fetch("/api/student/attendance-qr", {
        cache: "no-store",
      });
      const data = (await response.json().catch(() => null)) as
        | AttendanceQrResponse
        | { error?: string }
        | null;
      if (!response.ok || !data || !("codes" in data)) {
        setState({
          kind: "error",
          message:
            (data && "error" in data && data.error) ||
            "مقدرناش نجيب كود الحضور. جرّب تاني.",
        });
        return;
      }
      syncRef.current = {
        offsetMs: data.server_now - Date.now(),
        endsAt: data.window_ends_at,
      };
      setWindowSeconds(data.window_seconds);
      if (!data.linked || data.codes.length === 0) {
        setState({ kind: "unlinked" });
        return;
      }
      setState({ kind: "ready", codes: data.codes });
      setSelected((prev) => Math.min(prev, data.codes.length - 1));
    } catch {
      setState({ kind: "error", message: "مفيش اتصال. اتأكد من النت وجرّب تاني." });
    } finally {
      fetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // عدّاد + تجديد تلقائي عند نهاية النافذة، وتجديد فوري عند رجوع التبويب.
  useEffect(() => {
    if (state.kind !== "ready") return;
    const tick = () => {
      const sync = syncRef.current;
      if (!sync) return;
      const serverNow = Date.now() + sync.offsetMs;
      const left = Math.ceil((sync.endsAt - serverNow) / 1000);
      if (left <= 0) {
        void refresh();
      } else {
        setSecondsLeft(Math.min(left, windowSeconds));
      }
    };
    tick();
    const timer = setInterval(tick, 250);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [state.kind, refresh, windowSeconds]);

  const activeToken =
    state.kind === "ready" ? state.codes[selected]?.token : undefined;

  useEffect(() => {
    if (!activeToken) {
      setQrSrc(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const QRCode = (await import("qrcode")).default;
      const src = await QRCode.toDataURL(activeToken, {
        width: 480,
        margin: 2,
        errorCorrectionLevel: "M",
      });
      if (!cancelled) setQrSrc(src);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeToken]);

  return (
    <section className="card mt" aria-label="كود الحضور">
      <h3>كود الحضور</h3>
      <p className="card-sub">
        اعرض الكود ده للمدرس عشان يمسحه ويسجّل حضورك. الكود بيتغيّر كل{" "}
        {windowSeconds} ثانية، فصورة منه ما تنفعش بعدها.
      </p>

      {state.kind === "loading" ? (
        <p className="card-sub" style={{ marginTop: "1rem" }}>
          بنجهّز الكود…
        </p>
      ) : state.kind === "unlinked" ? (
        <p className="card-sub" style={{ marginTop: "1rem" }}>
          الكود هيظهر هنا بعد ما ترتبط بمدرس على المنصة. لحد وقتها استخدم
          بطاقة الحضور المطبوعة لو معاك.
        </p>
      ) : state.kind === "error" ? (
        <div style={{ marginTop: "1rem" }}>
          <p className="card-sub" role="alert">
            {state.message}
          </p>
          <button
            type="button"
            className="ghost-btn"
            style={{ marginTop: ".6rem" }}
            onClick={() => void refresh()}
          >
            جرّب تاني
          </button>
        </div>
      ) : (
        <div
          style={{
            marginTop: "1rem",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: ".7rem",
          }}
        >
          {state.codes.length > 1 ? (
            <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", justifyContent: "center" }}>
              {state.codes.map((code, index) => (
                <button
                  key={code.student_id}
                  type="button"
                  className={index === selected ? "chip on" : "chip"}
                  aria-pressed={index === selected}
                  onClick={() => setSelected(index)}
                >
                  {code.teacher_name || `مدرس ${index + 1}`}
                </button>
              ))}
            </div>
          ) : null}

          <div
            style={{
              background: "#fff",
              borderRadius: 16,
              padding: 12,
              lineHeight: 0,
              boxShadow: "var(--d-shadow)",
            }}
          >
            {qrSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrSrc}
                alt="كود حضور متجدد يمسحه المدرس"
                width={220}
                height={220}
                decoding="async"
                style={{ width: "min(220px, 64vw)", height: "auto" }}
              />
            ) : (
              <div style={{ width: "min(220px, 64vw)", aspectRatio: "1" }} />
            )}
          </div>

          <div
            style={{ width: "min(244px, 72vw)" }}
            role="timer"
            aria-label={`الكود هيتغيّر بعد ${secondsLeft} ثانية`}
          >
            <div
              style={{
                height: 6,
                borderRadius: 99,
                background: "var(--d-line2)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${(secondsLeft / windowSeconds) * 100}%`,
                  background: "var(--d-blue)",
                  borderRadius: 99,
                  transition: "width .25s linear",
                }}
              />
            </div>
            <p
              className="card-sub"
              style={{ textAlign: "center", marginTop: ".4rem" }}
            >
              هيتغيّر بعد {secondsLeft} ثانية
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
