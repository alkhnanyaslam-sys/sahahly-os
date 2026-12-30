"use client";
import { useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import "./magic.css";

export function WordRotate({ words }: { words: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((v) => (v + 1) % words.length), 2200);
    return () => clearInterval(t);
  }, [words.length]);
  return <span key={i} className="nz-magic-word nz-magic-glow">{words[i]}</span>;
}

export function NumberTicker({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [n, setN] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (value < 100 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(value); return; }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return; io.disconnect(); setN(0);
      const t0 = performance.now();
      const tick = (t: number) => { const p = Math.min(1, (t - t0) / 1400); setN(Math.round(value * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el); return () => io.disconnect();
  }, [value]);
  return <span ref={ref} className="nz-num">{n.toLocaleString("ar-EG")}{suffix}</span>;
}

export function Spotlight({ children, className = "" }: { children: ReactNode; className?: string }) {
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return <div className={`nz-magic-spot ${className}`} onMouseMove={onMove}>{children}</div>;
}

export function Meteors({ count = 7 }: { count?: number }) {
  return <span className="nz-magic-meteors" aria-hidden="true">{Array.from({ length: count }).map((_, i) => (
    <i key={i} style={{ top: `${(i * 37) % 55}%`, insetInlineStart: `${18 + ((i * 23) % 75)}%`, animationDelay: `${i * 0.9}s` }} />
  ))}</span>;
}

export function ProgressCircle({ pct, label }: { pct: number; label: string }) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  const c = 2 * Math.PI * 30;
  return (
    <span style={{ display: "inline-grid", placeItems: "center", width: 76, height: 76, position: "relative" }} role="img" aria-label={`${label}: ${p}٪`}>
      <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
        <circle cx="38" cy="38" r="30" fill="none" stroke="rgba(47,123,255,.18)" strokeWidth="8" />
        <circle cx="38" cy="38" r="30" fill="none" stroke="url(#nzMagicGrad)" strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} transform="rotate(-90 38 38)" style={{ transition: "stroke-dashoffset 1s ease" }} />
        <defs><linearGradient id="nzMagicGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1457e6" /><stop offset="1" stopColor="#0bb39a" /></linearGradient></defs>
      </svg>
      <b className="nz-num" style={{ position: "absolute", fontSize: "1rem" }}>{p.toLocaleString("ar-EG")}٪</b>
    </span>
  );
}

export function Confetti({ fire }: { fire: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => { if (!fire) return; setOn(true); const t = setTimeout(() => setOn(false), 3200); return () => clearTimeout(t); }, [fire]);
  if (!on) return null;
  const colors = ["#1457e6", "#0bb39a", "#7b5cff", "#f5b301", "#ff5c7a"];
  return <span className="nz-magic-confetti" aria-hidden="true">{Array.from({ length: 70 }).map((_, i) => (
    <i key={i} style={{ insetInlineStart: `${(i * 37) % 100}%`, background: colors[i % colors.length], animationDelay: `${(i % 14) * 0.12}s`, transform: `rotate(${(i * 53) % 360}deg)` }} />
  ))}</span>;
}

export function ScratchReveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const draw = () => {
      const r = cv.parentElement!.getBoundingClientRect();
      cv.width = Math.max(1, Math.floor(r.width)); cv.height = Math.max(1, Math.floor(r.height));
      const ctx = cv.getContext("2d")!;
      const g = ctx.createLinearGradient(0, 0, cv.width, cv.height);
      g.addColorStop(0, "#1457e6"); g.addColorStop(0.55, "#0bb39a"); g.addColorStop(1, "#7b5cff");
      ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = "#fff"; ctx.font = "bold 17px sans-serif"; ctx.textAlign = "center";
      ctx.fillText("اكشط هنا واكتشف خصمك", cv.width / 2, cv.height / 2 + 6);
    };
    draw(); window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, []);
  const scratch = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (done) return;
    const cv = ref.current!; const ctx = cv.getContext("2d")!;
    const r = cv.getBoundingClientRect();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath(); ctx.arc(e.clientX - r.left, e.clientY - r.top, 34, 0, Math.PI * 2); ctx.fill();
  };
  return (
    <div className="nz-magic-scratch">
      {children}
      {!done && <canvas ref={ref} aria-label="اكشط لإظهار الخصم" onPointerMove={(e) => { if (e.buttons) scratch(e); }} onPointerDown={scratch} />}
      {!done && <button type="button" onClick={() => setDone(true)} style={{ position: "absolute", bottom: 8, insetInlineEnd: 10, zIndex: 2, background: "rgba(255,255,255,.92)", border: 0, borderRadius: 999, padding: ".3rem .8rem", fontWeight: 700, cursor: "pointer" }}>إظهار الخصم</button>}
    </div>
  );
}
