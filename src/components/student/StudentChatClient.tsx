"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bot, Loader2, MessagesSquare, Send } from "lucide-react";
import { bidi } from "@/lib/text-dir";
import { cn } from "@/lib/utils";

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
    <div className="panel flex min-h-[30rem] flex-col overflow-hidden">
      <div className="surface-navy flex flex-wrap items-center gap-3 px-4 py-3.5">
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: "#0d9488", boxShadow: "0 3px 0 #0f766e" }}>
          <Bot size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold leading-5 text-white">مساعد المذاكرة</p>
          <p className="truncate text-caption leading-5 text-white/65">
            {contextLabel ? `بيجاوبك على قد ${contextLabel}` : "بيجاوبك من موادك"} · من بنك الأسئلة المتحقق
          </p>
        </div>
        <label htmlFor="chat-subject" className="text-sm font-bold text-white">
          المادة
        </label>
        <select
          id="chat-subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          className="input min-h-11 w-auto flex-1 sm:flex-none"
        >
          <option value="">كل موادي</option>
          {subjects.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <span className="w-full text-caption leading-5 text-white/60 sm:w-auto">
          الإجابات من بنك الأسئلة المتحقق، مش من ذاكرة نموذج.
        </span>
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-md py-8 text-center">
            <span aria-hidden="true" className="mx-auto flex size-14 items-center justify-center rounded-full" style={{ backgroundColor: "var(--violet-soft)", color: "var(--violet)" }}>
              <MessagesSquare size={26} />
            </span>
            <p className="mt-3 text-base font-extrabold text-ink">اسأل عن درس أو سؤال من موادك</p>
            <p className="mt-2 text-sm leading-7 text-ink-soft">
              اكتب اسم الدرس أو نص السؤال، وهرجع لك بالإجابة والشرح المخزّنين في بنك
              الأسئلة. لو مش لاقي إجابة موثوقة هقولك صراحة بدل ما أخترع.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {["اشرح لي: ", "ما الفرق بين ", "إيه أهم فكرة في درس "].map((starter) => (
                <button
                  key={starter}
                  type="button"
                  className="btn-violet-soft min-h-11 px-3 text-sm"
                  onClick={() => {
                    setInput(starter);
                    inputRef.current?.focus();
                  }}
                >
                  {starter.trim()}…
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message, index) => (
            <div
              key={index}
              className={cn("flex", message.role === "student" ? "justify-start" : "justify-end")}
            >
              <div
                className={cn(
                  "max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-7 sm:max-w-[75%]",
                  message.role === "student"
                    ? "text-white"
                    : "border border-line text-ink"
                )}
                dir={bidi(message.text).dir}
                style={message.role === "student" ? { backgroundColor: "var(--primary)" } : { backgroundColor: "var(--violet-soft)" }}
              >
                {message.text}
                {message.role === "assistant" && message.source ? (
                  <p className="mt-2 border-t border-line pt-2 text-caption leading-5 text-ink-muted">
                    المصدر: بنك الأسئلة — {message.source.subject}
                    {message.source.topic ? ` · ${message.source.topic}` : ""} ·{" "}
                    <Link href="/student/bank" className="font-bold underline">
                      اتمرّن من البنك
                    </Link>
                  </p>
                ) : null}
                {message.role === "assistant" && message.grounded === false ? (
                  <p className="mt-2 text-caption leading-5 text-ink-muted">
                    الرد ده إرشاد عام، مش إجابة موثقة من البنك.
                  </p>
                ) : null}
              </div>
            </div>
          ))
        )}
        {busy ? (
          <div className="flex justify-end" role="status" aria-label="المساعد بيبحث في بنك الأسئلة">
            <div className="flex items-center gap-2 rounded-2xl border border-line px-4 py-3 text-sm text-ink-muted" style={{ backgroundColor: "var(--violet-soft)" }}>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ببحث في بنك الأسئلة…
            </div>
          </div>
        ) : null}
      </div>

      {error ? (
        <p className="border-t border-line px-4 py-2 text-sm font-semibold text-danger-600" role="alert">
          {error}
        </p>
      ) : null}

      <form
        className="border-t border-line px-4 py-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <div className="flex items-end gap-2">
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
            placeholder="اكتب سؤالك أو اسم الدرس…"
            aria-label="رسالتك للمساعد"
            className="input min-h-11 flex-1 resize-none leading-7"
            disabled={busy}
          />
          <button
            type="submit"
            className="btn-teal min-h-11 shrink-0 px-4"
            disabled={busy || input.trim().length < 3}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Send className="h-4 w-4 -scale-x-100" aria-hidden />
            )}
            ابعت
          </button>
        </div>
        <p className="mt-1.5 text-caption leading-5 text-ink-muted">
          {input.length}/{MAX_MESSAGE} حرف · أثناء اختبار جارٍ المساعد ما بيكشفش إجابات
          أسئلته.
        </p>
      </form>
    </div>
  );
}
