"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { bidi } from "@/lib/text-dir";

/**
 * المدرّس اللي بيقعد مع الطالب بعد الكويز.
 *
 * طلب صاحب المنصة: «مش لازم ندور احنا على التحليل» - التحليل بييجي لوحده أول ما
 * الشات يفتح، وبعدها الطالب بيسأل. وكل إجابة عن سؤال في الكويز بتيجي من صف
 * البنك اللي الكويز اتولّد منه، مش من الموديل.
 */

interface CoachItemRef {
  number: number;
  label: string;
}

interface Message {
  role: "coach" | "student";
  text: string;
}

export default function QuizCoach({ quizId, items = [] }: { quizId: string; items?: CoachItemRef[] }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const ask = useCallback(
    async (payload: { question?: string; itemNumber?: number }) => {
      setBusy(true);
      setError(null);
      try {
        const response = await fetch(`/api/student/quiz/${quizId}/coach`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await response.json()) as { reply?: string; error?: string };
        if (!response.ok || !data.reply) {
          setError(data.error ?? "المدرّس مش متاح دلوقتي.");
          return;
        }
        setMessages((current) => [...current, { role: "coach", text: data.reply as string }]);
      } catch {
        setError("مش عارفين نوصل للمدرّس دلوقتي.");
      } finally {
        setBusy(false);
      }
    },
    [quizId]
  );

  // التحليل بيطلب لوحده أول ما الصفحة تفتح - ده الطلب نفسه: الطالب مايدورش عليه.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void ask({});
  }, [ask]);

  const send = async (text: string, itemNumber?: number) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setMessages((current) => [...current, { role: "student", text: trimmed }]);
    setInput("");
    await ask({ question: trimmed, itemNumber });
  };

  return (
    <section className="panel p-4 sm:p-5">
      <h2 className="mb-3 text-base font-extrabold text-ink">مدرّس الكويز</h2>

      {messages.length === 0 && busy && (
        <div aria-busy="true" aria-live="polite">
          <p className="text-sm font-semibold text-ink-soft">بيقرا كويزك ويكتب التحليل…</p>
          <div className="mt-3 space-y-2">
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-2/3" />
          </div>
        </div>
      )}

      <div className="space-y-3">
        {messages.map((message, index) => (
          <div
            key={index}
            className={
              message.role === "coach"
                ? "explanation"
                : "rounded-card border border-line bg-surface-muted px-4 py-3 text-sm leading-8 text-ink"
            }
          >
            <p className={`whitespace-pre-wrap ${bidi(message.text).align}`} dir={bidi(message.text).dir}>
              {message.text}
            </p>
          </div>
        ))}
      </div>

      {items.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {items.map((item) => (
            <button
              key={item.number}
              type="button"
              disabled={busy}
              onClick={() => void send(`اشرحلي سؤال ${item.number}: ${item.label}`, item.number)}
              className="btn-secondary px-3 text-xs"
            >
              اسأل عن سؤال {item.number}
            </button>
          ))}
        </div>
      )}

      {error && <p role="alert" className="alert-error mt-3">{error}</p>}

      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={2}
          maxLength={600}
          placeholder="اسأل عن أي حاجة في الكويز ده…"
          className="input min-h-11 resize-none leading-7"
        />
        <button type="submit" disabled={busy || !input.trim()} className="btn-primary shrink-0 px-4" aria-label="ابعت السؤال">
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
        </button>
      </form>
    </section>
  );
}
