"use client";

import "@/components/magic/magic.css";
import DemoIcon from "@/components/dashboard/DemoIcon";
import BrandMark from "@/components/BrandMark";
import { useEffect, useRef, useState } from "react";

interface ChatMessage {
  role: "teacher" | "assistant";
  text: string;
  actions?: { label: string; href: string }[];
}

const SUGGESTIONS = ["كام نتيجة مستنية اعتمادي؟", "مين غاب كتير؟", "أنهي مجموعة أقوى؟", "إيه التقييمات الجاية؟", "اعمل كويز «مراجعة» من 20", "لخصلي النهاردة"];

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
      text: "أهلًا بيك! أنا «نظملي»، مساعدك المتوصل ببياناتك: طلابك ومجموعاتك وحضورك ونتائج الكويزات والامتحانات واعتمادها وتقاريرك ومدفوعاتك وبروموك. أقدر أحلل وأنشئ مجموعة أو كويز وأجهز تقرير ولي أمر — اسألني بالعربي عادي.",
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
        body: JSON.stringify({
          message: trimmed,
          history: messages.slice(-8).map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            text: m.text,
          })),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
        actions?: { label: string; href: string }[];
      };
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text:
            response.ok && data.reply
              ? data.reply
              : data.error || "المساعد مش متاح دلوقتي. جرّب تاني بعد شوية.",
          actions: data.actions ?? [],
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
        title="مساعد المدرس"
        className="nz-floatable nz-magic-beam no-print fixed bottom-[5.4rem] end-[1.2rem] z-[110] grid size-14 min-[821px]:size-[64px] place-items-center rounded-full border-[3px] border-white bg-[linear-gradient(140deg,#071a3d,#1457e6_60%,#0bb39a)] text-white shadow-[0_14px_30px_-10px_rgba(20,87,230,.65)] lg:bottom-[1.2rem]"
      >
        <BrandMark className="h-9 w-9" />
        <span className="absolute -top-1 -start-1 size-3.5 animate-pulse rounded-full border-2 border-white bg-[#0bb39a]" aria-hidden="true" />
      </button>
    );
  }

  return (
    <section
      aria-label="مساعد المدرس"
      className="nz-magic-beam no-print fixed bottom-[9.6rem] end-[1.2rem] z-[115] flex h-[min(620px,calc(100dvh-8rem))] w-[min(410px,calc(100vw-1.4rem))] flex-col overflow-hidden rounded-[22px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] shadow-[0_18px_44px_-16px_rgba(10,30,70,.35)] lg:bottom-[5.6rem]"
    >
      <header className="flex items-start gap-[0.7rem] bg-[linear-gradient(120deg,#2a1a7a,#1457e6_60%,#0bb39a)] px-4 py-[0.85rem] text-white">
        <span className="nz-magic-beam grid size-[48px] shrink-0 place-items-center rounded-full bg-[#071a3d]" aria-hidden="true">
          <BrandMark className="h-8 w-8" />
        </span>
        <div className="min-w-0">
          <h2 className="font-extrabold leading-[1.3]">أنا <span className="nz-magic-glow">نظملي</span> — مساعدك</h2>
          <p className="text-[0.78rem] leading-[1.5] text-[#d7e6ff]">متوصل بطلابك ونتائجك وتقاريرك ومدفوعاتك — وبيجاوب من بياناتك الحقيقية بس</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="اقفل المساعد"
          className="ms-auto grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-white/[0.14] text-white"
        >
          <DemoIcon name="x" size={18} aria-hidden="true" />
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.map((message, index) => (
          <div
            key={index}
            className={
              message.role === "teacher"
                ? "nz-chat-bubble mr-auto w-fit max-w-[85%] rounded-[18px] rounded-bl-[12px] px-3.5 py-2.5 text-sm font-semibold leading-7 text-white"
                : "ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-[12px] bg-[light-dark(#edf1f8,#1b2947)] px-3.5 py-2.5 text-sm leading-7 text-[light-dark(#0a1e46,#f2f6ff)]"
            }
          >
            {message.text}
            {message.actions?.length ? (
              <span className="mt-2 flex flex-wrap gap-1.5">
                {message.actions.map((action) => (
                  <a
                    key={action.href + action.label}
                    href={action.href}
                    {...(action.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
                    className="rounded-full bg-[#1457e6] px-3 py-1 text-xs font-bold text-white"
                  >
                    {action.label}
                  </a>
                ))}
              </span>
            ) : null}
          </div>
        ))}
        {busy ? (
          <p className="inline-flex items-center gap-2 text-sm text-[light-dark(#5d6d8c,#a9b8d2)]" role="status">
            <DemoIcon name="loader" size={15} className="animate-spin" aria-hidden="true" />
            بيبص على بياناتك...
          </p>
        ) : null}
      </div>

      <div className="space-y-2 border-t border-[light-dark(#e2e8f4,#263453)] px-4 py-3">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={busy}
              onClick={() => ask(suggestion)}
              className="min-h-9 rounded-full border border-[light-dark(#e2e8f4,#263453)] px-3 py-1.5 text-xs font-bold text-[light-dark(#334155,#c3d2ea)] transition-colors hover:border-[#1457e6] hover:bg-[light-dark(#e8f0fe,#16294f)] hover:text-[light-dark(#0d43b8,#9dc2ff)] disabled:opacity-50"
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
            placeholder="اسأل عن نتائجك أو طلابك أو مجموعاتك…"
            className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 min-w-0 flex-1 resize-none"
          />
          <button
            type="button"
            onClick={() => void ask(input)}
            disabled={busy || !input.trim()}
            aria-label="ابعت السؤال"
            className="nz-btn nz-sm min-h-11 shrink-0 px-3.5"
          >
            <DemoIcon name="send" size={16} aria-hidden="true" className="-scale-x-100" />
          </button>
        </div>
      </div>
    </section>
  );
}
