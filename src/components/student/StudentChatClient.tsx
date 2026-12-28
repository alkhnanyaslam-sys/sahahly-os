"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { bidi } from "@/lib/text-dir";
import DemoIcon, { DemoSpinner } from "@/components/student/DemoIcon";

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
}: {
  subjects: string[];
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
        setError(data.error ?? "المساعد مش متاح دلوقتي. جرّب تاني.");
        setInput(message);
      }
    } catch {
      setError("مش عارفين نوصل للمساعد دلوقتي. اتأكد من النت وجرّب تاني.");
      setInput(message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return (
    <>
      {/* x-assistant-head الديمو: بطاقة الرأس ورقائق «اشرحلي» قبل العنوان */}
      <section className="card mb" id="x-assistant-head">
        <h3>
          <DemoIcon name="bot" /> مدرسك المصري في نظملي
        </h3>
        <p className="card-sub">
          {contextLabel ?? "صفك"} — موادك المفتوحة: {subjects.join("، ")}. بيشرح خطوة
          بخطوة بأمثلة مصرية، ومش بيخلط مناهج ولا بيكشف إجابة اختبار شغال.
        </p>
        <div className="x-share" style={{ border: 0, paddingTop: ".6rem", marginTop: 0 }}>
          {subjects.slice(0, 3).map((name) => (
            <button
              key={name}
              type="button"
              className="ghost-btn"
              disabled={busy}
              onClick={() => void send(`اشرحلي ${name}`)}
            >
              اشرحلي {name}
            </button>
          ))}
          <button
            type="button"
            className="ghost-btn"
            disabled={busy}
            onClick={() => void send("اعملي خطة مذاكرة")}
          >
            خطة مذاكرة
          </button>
        </div>
      </section>
      {header}
    <section className="card">
      <div ref={listRef} className="chat" id="chat-box" aria-live="polite" style={{ maxHeight: "30rem" }}>
        {messages.length === 0 ? (
          <>
            <div className="msg bot">
              أهلًا يا {firstName ?? "بطل"}، أنا مساعد المذاكرة. اسألني في أي درس، وهجاوبك من بنك
              الأسئلة الموثّق بس — ولو مش متأكد هقولك بصراحة.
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
          <div className="msg bot" role="status" aria-label="المساعد بيبحث في بنك الأسئلة">
            <DemoSpinner size={16} aria-hidden /> ببحث في بنك الأسئلة…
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
            placeholder="اكتب سؤالك هنا…"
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
