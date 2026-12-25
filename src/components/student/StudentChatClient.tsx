"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { bidi } from "@/lib/text-dir";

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
}

export default function StudentChatClient({
  subjects,
  contextLabel,
}: {
  subjects: string[];
  /** صف الطالب وشعبته: المساعد بيجاوب من مواد المسار ده بس. */
  contextLabel?: string | null;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [subject, setSubject] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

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
        body: JSON.stringify({ message, ...(subject ? { subject } : {}) }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
        grounded?: boolean;
        source?: { subject: string; topic: string | null } | null;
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
    <section className="card">
      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "center", marginBottom: ".8rem" }}>
        <label htmlFor="chat-subject" className="label" style={{ margin: 0 }}>
          المادة
        </label>
        <select
          id="chat-subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          className="input"
          style={{ width: "auto", flex: "1 1 160px" }}
        >
          <option value="">كل موادي</option>
          {subjects.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <span className="small muted">
          {contextLabel ? `بيجاوبك على قد ${contextLabel} · ` : ""}الإجابات من بنك الأسئلة المتحقق، مش من ذاكرة نموذج.
        </span>
      </div>

      <div ref={listRef} className="chat" id="chat-box" aria-live="polite" style={{ maxHeight: "30rem" }}>
        {messages.length === 0 ? (
          <>
            <div className="msg bot">
              أهلًا بيك، أنا مساعد المذاكرة. اسألني في أي درس، وهجاوبك من بنك الأسئلة
              الموثّق بس — ولو مش متأكد هقولك بصراحة.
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
            <Loader2 size={16} className="animate-spin" aria-hidden /> ببحث في بنك الأسئلة…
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
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <div className="chat-in">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value.slice(0, MAX_MESSAGE))}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send(input);
              }
            }}
            rows={2}
            maxLength={MAX_MESSAGE}
            placeholder="اكتب سؤالك هنا…"
            aria-label="رسالتك للمساعد"
            className="input" style={{ flex: 1, resize: "none", lineHeight: 1.75 }}
            disabled={busy}
          />
          <button
            type="submit"
            className="btn teal sm"
            disabled={busy || input.trim().length < 3}
          >
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
            ابعت
          </button>
        </div>
        <p className="tiny muted" style={{ marginTop: ".4rem" }}>
          {input.length}/{MAX_MESSAGE} حرف · أثناء اختبار جارٍ المساعد ما بيكشفش إجابات
          أسئلته.
        </p>
      </form>
    </section>
  );
}
