"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { bidi } from "@/lib/text-dir";
import DemoIcon, { DemoSpinner } from "@/components/student/DemoIcon";
import { Meteors, NumberTicker, Spotlight, WordRotate } from "@/components/magic/Magic";

/**
 * واجهة مساعد المذاكرة: رسائل الطالب والردود الموثقة من بنك الأسئلة.
 * المحادثة في ذاكرة الصفحة بس — مفيش سجل مخزّن على الخادم.
 */

const MAX_MESSAGE = 600;

interface Message {
  role: "student" | "assistant";
  text: string;
  grounded?: boolean;
  source?: { subject: string; topic: string | null } | null;
  actions?: { label: string; href: string }[];
}

export default function StudentChatClient({
  subjects,
  contextLabel,
  firstName,
  header,
  overview,
}: {
  subjects: string[];
  overview?: { teachers: number; today: number; pending: number; overdue: number; videos: number; mistakesDue: number };
  /** صف الطالب وشعبته: المساعد بيجاوب من مواد المسار ده بس. */
  contextLabel?: string | null;
  firstName?: string;
  /** الرجوع + عنوان القسم: بيتحطوا بين بطاقة الرأس وبطاقة الشات زي الديمو. */
  header?: ReactNode;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [subject, setSubject] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    setInput("");
    setMessages((current) => [...current, { role: "student", text: message }]);
    try {
      const response = await fetch("/api/student/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          ...(subject ? { subject } : {}),
          history: messages.slice(-8).map((m) => ({
            role: m.role === "student" ? "user" : "assistant",
            text: m.text,
          })),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
        grounded?: boolean;
        source?: { subject: string; topic: string | null } | null;
        actions?: { label: string; href: string }[];
        complete_at?: string;
      };
      if (data.reply) {
        setMessages((current) => [
          ...current,
          {
            role: "assistant",
            text: data.reply as string,
            grounded: data.grounded,
            source: data.source ?? null,
            actions: data.actions ?? [],
          },
        ]);
        if (data.complete_at) {
          setError("كمّل بياناتك الدراسية من صفحة اختيار الشعبة وبعدين ارجع اسأل.");
        }
      } else {
        setError(data.error ?? "نظملي مش متاح دلوقتي. جرّب تاني.");
        setInput(message);
      }
    } catch {
      setError("مش عارفين نوصل لنظملي دلوقتي. اتأكد من النت وجرّب تاني.");
      setInput(message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return (
    <>
      {/* x-assistant-head الديمو: بطاقة الرأس ورقائق «اشرحلي» قبل العنوان */}
      <Spotlight className="card mb nz-magic-beam" >
        <div id="x-assistant-head" style={{ position: "relative" }}>
          <Meteors count={5} />
          <div style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap" }}>
            <span className="nz-magic-beam" style={{ width: 76, height: 76, borderRadius: "50%", display: "grid", placeItems: "center", background: "linear-gradient(145deg,#071a3d,#1457e6)", boxShadow: "0 12px 32px rgba(20,87,230,.35)", flex: "0 0 auto" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/icon-192.png" alt="نظملي" width={64} height={64} style={{ width: 64, height: 64, borderRadius: "50%", objectFit: "cover" }} />
            </span>
            <div style={{ minWidth: 220, flex: 1 }}>
              <h3 style={{ margin: 0, fontSize: "1.55rem" }}>أنا <span className="nz-magic-glow">نظملي</span></h3>
              <p className="card-sub" style={{ margin: ".35rem 0 0" }}>
                مساعدك الشخصي ومتوصل بكل حاجة خاصة بيك: مدرسينك ومجموعاتك وكويزاتك ومواعيدك وفيديوهاتك ونتائجك.
                أقدر <WordRotate words={["أشرح لك", "ألخص لك", "أعملك أسئلة", "أنظم يومك"]} /> من مكان واحد.
              </p>
              <p className="tiny muted" style={{ marginTop: ".4rem" }}>{contextLabel ?? "صفك"} — موادك: {subjects.join("، ")}</p>
            </div>
          </div>
          {overview ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(105px,1fr))", gap: ".6rem", marginTop: "1rem" }} aria-label="حالتك دلوقتي">
              {[
                ["كويزات انهارده", overview.today], ["اللي وراك", overview.pending],
                ["متأخر", overview.overdue], ["فيديوهات متاحة", overview.videos],
                ["أخطاء للمراجعة", overview.mistakesDue], ["مدرسينك", overview.teachers],
              ].map(([label, value]) => (
                <div key={label as string} style={{ border: "1px solid rgba(47,123,255,.25)", borderRadius: 14, padding: ".65rem", textAlign: "center", background: "rgba(20,87,230,.06)" }}>
                  <b style={{ display: "block", fontSize: "1.25rem" }}><NumberTicker value={value as number} /></b>
                  <span className="tiny muted">{label}</span>
                </div>
              ))}
            </div>
          ) : null}
          <div className="x-share" style={{ border: 0, paddingTop: ".8rem", marginTop: 0 }}>
            {["مين عنده كويزات انهارده؟", "إيه اللي ورايا؟", "مدرسيني ومجموعاتي", "فيديوهاتي ومواعيدي", "نتائجي", "تقدر تساعدني في إيه؟"].map((q) => (
              <button key={q} type="button" className="ghost-btn" disabled={busy} onClick={() => void send(q)}>{q}</button>
            ))}
            {subjects.slice(0, 2).map((name) => (
              <button key={name} type="button" className="ghost-btn" disabled={busy} onClick={() => void send(`اشرحلي درس مهم في ${name}`)}>اشرحلي {name}</button>
            ))}
            <button type="button" className="ghost-btn" disabled={busy} onClick={() => void send(`لخصلي أهم درس في ${subjects[0] ?? "مادتي"}`)}>لخصلي درس</button>
            <button type="button" className="ghost-btn" disabled={busy} onClick={() => void send(`اعملي 5 أسئلة تدريب في ${subjects[0] ?? "مادتي"} من غير ما تقول الإجابات الأول`)}>اعملي أسئلة</button>
          </div>
        </div>
      </Spotlight>
      {header}
    <section className="card">
      <div ref={listRef} className="chat" id="chat-box" aria-live="polite" style={{ maxHeight: "30rem" }}>
        {messages.length === 0 ? (
          <>
            <div className="msg bot">
              أهلًا يا {firstName ?? "بطل"}، أنا نظملي ومتوصل بحسابك ومدرسينك ومجموعاتك. اسألني: «مين عنده كويزات انهارده؟» أو «إيه اللي ورايا؟»، أو اطلب شرح وتلخيص وأسئلة في أي درس.
            </div>
          </>
        ) : (
          messages.map((message, index) => (
            <div
              key={index}
              className={`msg ${message.role === "student" ? "me" : "bot"}`}
              style={{ whiteSpace: "pre-wrap" }}
              dir={bidi(message.text).dir}
            >
              <div>
                {message.text}
                {message.role === "assistant" && message.source ? (
                  <p className="tiny muted" style={{ marginTop: ".5rem" }}>
                    المصدر: بنك الأسئلة — {message.source.subject}
                    {message.source.topic ? ` · ${message.source.topic}` : ""} ·{" "}
                    <Link href="/student/bank" className="font-bold underline">
                      اتمرّن من البنك
                    </Link>
                  </p>
                ) : null}
                {message.actions?.length ? (
                  <p style={{ marginTop: ".6rem", display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
                    {message.actions.map((action) => (
                      <Link key={action.href + action.label} href={action.href} className="ghost-btn">
                        {action.label}
                      </Link>
                    ))}
                  </p>
                ) : null}
                {message.role === "assistant" && message.grounded === false ? (
                  <p className="tiny muted" style={{ marginTop: ".5rem" }}>
                    الرد ده إرشاد عام، مش إجابة موثقة من البنك.
                  </p>
                ) : null}
              </div>
            </div>
          ))
        )}
        {busy ? (
          <div className="msg bot" role="status" aria-label="نظملي بيفكر">
            <DemoSpinner size={16} aria-hidden /> نظملي بيفكر ويراجع بياناتك…
          </div>
        ) : null}
      </div>

      {error ? (
        <p className="warn-strip" role="alert" style={{ marginTop: ".8rem" }}>
          {error}
        </p>
      ) : null}

      <div className="suggest">
        {["اشرح قانون نيوتن الثاني", "إزاي أذاكر الكيمياء العضوية؟", "اعملي خطة مراجعة أسبوع"].map((q) => (
          <button key={q} type="button" className="chip" onClick={() => void send(q)} disabled={busy}>
            {q}
          </button>
        ))}
        {/* اختيار المادة وظيفي حقيقي: بيقيّد بحث المساعد في بنك المادة */}
        <label htmlFor="chat-subject" className="sr-only">المادة</label>
        <select
          id="chat-subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          className="chip"
          style={{ marginInlineStart: "auto" }}
          aria-label="المادة اللي المساعد يبحث فيها"
        >
          <option value="">كل موادي</option>
          {subjects.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <div className="chat-in">
          <input
            ref={inputRef}
            id="chat-input"
            value={input}
            onChange={(event) => setInput(event.target.value.slice(0, MAX_MESSAGE))}
            maxLength={MAX_MESSAGE}
            placeholder="اسأل نظملي عن كويزاتك أو اطلب شرح وتلخيص وأسئلة…"
            aria-label="سؤالك"
            disabled={busy}
          />
          <button type="submit" className="btn" disabled={busy || input.trim().length < 3}>
            {busy ? <DemoSpinner size={16} aria-hidden /> : null}
            ابعت
          </button>
        </div>
      </form>
    </section>
    </>
  );
}
