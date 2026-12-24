"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, MessageCircle, Send, X } from "lucide-react";

interface ChatMessage {
  role: "teacher" | "assistant";
  text: string;
}

const SUGGESTIONS = [
  "كام طالب نشط عندي؟",
  "مين غاب النهاردة؟",
  "كام ورقة مستنية مراجعتي؟",
  "حصّلت كام الشهر ده ومين عليه باقي؟",
];

/**
 * شات عائم للمدرس داخل لوحته. الردود من بياناته الحقيقية عبر
 * /api/teacher/chat (خادمي، مقيّد بحسابه) — مفيش أرقام مخترعة
 * ومفيش مفاتيح في العميل.
 */
export default function TeacherChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: "أهلًا بيك في نظملي. اسألني عن طلابك ومجموعاتك والحضور والغياب والتصحيح والمدفوعات، وأجاوبك من بياناتك الحقيقية.",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, open, busy]);

  async function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || busy) return;
    setMessages((prev) => [...prev, { role: "teacher", text: trimmed }]);
    setInput("");
    setBusy(true);
    try {
      const response = await fetch("/api/teacher/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
      };
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text:
            response.ok && data.reply
              ? data.reply
              : data.error || "المساعد مش متاح دلوقتي. جرّب تاني بعد شوية.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: "مفيش اتصال. جرّب تاني." },
      ]);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="افتح مساعد المدرس"
        className="no-print fixed bottom-20 left-4 z-50 flex min-h-12 items-center gap-2 rounded-pill bg-[var(--primary)] px-4 py-3 text-sm font-extrabold text-white shadow-[0_4px_0_#1e40af,var(--shadow-pop)] transition-transform hover:scale-[1.03] active:translate-y-1 active:shadow-[0_0_0_#1e40af,var(--shadow-pop)] lg:bottom-5 lg:left-5"
      >
        <MessageCircle size={18} aria-hidden="true" />
        مساعدك
      </button>
    );
  }

  return (
    <section
      aria-label="مساعد المدرس"
      className="no-print fixed bottom-[4.75rem] left-4 z-50 flex max-h-[min(34rem,calc(100dvh-6rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-panel border border-line bg-surface shadow-pop lg:bottom-5 lg:max-h-[min(34rem,calc(100dvh-2.5rem))]"
    >
      <header className="sidebar-navy flex items-center justify-between px-4 py-3 text-white">
        <div>
          <h2 className="text-sm font-extrabold">مساعدك في نظملي</h2>
          <p className="text-xs text-white/60">بيجاوب من بياناتك الحقيقية بس</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="اقفل المساعد"
          className="flex size-11 items-center justify-center rounded-control text-white/80 hover:bg-white/10 hover:text-white"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.map((message, index) => (
          <div
            key={index}
            className={
              message.role === "teacher"
                ? "mr-auto w-fit max-w-[85%] rounded-panel rounded-bl-control bg-[var(--primary)] px-3.5 py-2.5 text-sm font-semibold leading-7 text-white"
                : "ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-panel rounded-br-control bg-surface-muted px-3.5 py-2.5 text-sm leading-7 text-ink"
            }
          >
            {message.text}
          </div>
        ))}
        {busy ? (
          <p className="inline-flex items-center gap-2 text-sm text-ink-muted" role="status">
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            بيبص على بياناتك...
          </p>
        ) : null}
      </div>

      <div className="space-y-2 border-t border-line px-4 py-3">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={busy}
              onClick={() => ask(suggestion)}
              className="min-h-9 rounded-pill border border-line px-3 py-1.5 text-xs font-bold text-ink-soft transition-colors hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary-hover)] disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <label className="sr-only" htmlFor="teacher-chat-input">
            سؤالك للمساعد
          </label>
          <textarea
            id="teacher-chat-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void ask(input);
              }
            }}
            rows={2}
            maxLength={500}
            placeholder="اسأل عن طلابك، الحضور، المدفوعات..."
            className="input min-w-0 flex-1 resize-none"
          />
          <button
            type="button"
            onClick={() => void ask(input)}
            disabled={busy || !input.trim()}
            aria-label="ابعت السؤال"
            className="btn-primary min-h-11 shrink-0 px-3.5"
          >
            <Send size={16} aria-hidden="true" className="-scale-x-100" />
          </button>
        </div>
      </div>
    </section>
  );
}
