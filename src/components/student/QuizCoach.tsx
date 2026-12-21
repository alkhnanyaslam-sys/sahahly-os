"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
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
    <section className="rounded-panel border border-line bg-surface p-4">
      <header className="mb-3 flex items-center gap-2">
        <Sparkles size={16} className="text-sky-700" aria-hidden="true" />
        <h2 className="text-base font-extrabold text-ink">مدرّس الكويز</h2>
      </header>

      {messages.length === 0 && busy && (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          بيقرا كويزك ويكتب التحليل…
        </p>
      )}

      <div className="space-y-3">
        {messages.map((message, index) => (
          <div
            key={index}
            className={
              message.role === "coach"
                ? "rounded-lg bg-sky-50 px-3 py-2 text-sm leading-7 text-ink-soft"
                : "rounded-lg bg-surface-muted px-3 py-2 text-sm leading-7 text-ink"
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
              className="rounded-full border border-line px-3 py-1 text-xs text-ink-soft hover:bg-surface-muted disabled:opacity-50"
            >
              اسأل عن سؤال {item.number}
            </button>
          ))}
        </div>
      )}

      {error && <p className="mt-3 text-xs leading-6 text-rose-700">{error}</p>}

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
          className="input resize-none leading-7"
        />
        <button type="submit" disabled={busy || !input.trim()} className="btn-primary px-3 py-2 disabled:opacity-50">
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
        </button>
      </form>
    </section>
  );
}
