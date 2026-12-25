"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import DemoIcon from "@/components/student/DemoIcon";
import { toArabicDigits } from "@/lib/utils";

interface Question {
  id: number;
  format: string;
  question: string;
  options: string[];
}

export default function ExamRoundClient({
  subjects,
  remaining,
  planLabel,
}: {
  subjects: { subject: string; count: number }[];
  remaining: number | null;
  planLabel: string;
}) {
  const [subject, setSubject] = useState(subjects[0]?.subject ?? "");
  const [round, setRound] = useState<{ id: string; questions: Question[] } | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ score: number; total: number; wrong: number; written: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/student/exam-round", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; round_id?: string; questions?: Question[] }
        | null;
      if (!response.ok || !body?.round_id || !body.questions) {
        setError(body?.error ?? "مقدرناش نبدأ الجولة.");
        return;
      }
      setRound({ id: body.round_id, questions: body.questions });
      setAnswers({});
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!round) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/student/exam-round/${round.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; score?: number; total?: number; wrong?: number; written?: number }
        | null;
      if (!response.ok) {
        setError(body?.error ?? "مقدرناش نسلّم الجولة.");
        return;
      }
      setResult({ score: body?.score ?? 0, total: body?.total ?? 0, wrong: body?.wrong ?? 0, written: body?.written ?? 0 });
      setRound(null);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid" style={{ gap: "1rem" }}>
      {error ? (
        <p role="alert" className="alert-error">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}

      {result ? (
        <section className="hero-band blue">
          <h2 style={{ fontSize: "1.4rem", fontWeight: 800 }}>
            {result.total > 0
              ? `نتيجتك: ${toArabicDigits(result.score)} من ${toArabicDigits(result.total)}`
              : "الأسئلة دي كلها مكتوبة، ومستنية تصحيح."}
          </h2>
          <p style={{ color: "#d7e6ff", margin: ".4rem 0 0" }}>
            {result.written > 0 ? (
              <span style={{ display: "block", marginTop: ".5rem", fontSize: ".85rem", fontWeight: 600 }}>
                و{toArabicDigits(result.written)} سؤال مكتوب مستني تصحيح، مش محسوب في الدرجة.
              </span>
            ) : null}
            {result.wrong > 0
              ? `${toArabicDigits(result.wrong)} سؤال غلط راحوا لجدول المراجعة، وهيرجعوا لك على التباعد.`
              : "كل الأسئلة صح. جرّب مادة تانية أو مستوى أصعب."}
          </p>
        </section>
      ) : null}

      {!round ? (
        <>
          <section className="hero-band blue">
            <h2 style={{ fontSize: "1.4rem", fontWeight: 800 }}>
              امتحان محاكاة{subject ? ` — ${subject}` : ""}
            </h2>
            <p style={{ color: "#d7e6ff", margin: ".4rem 0 1rem" }}>
              أسئلة بأسلوب الامتحان من كل الفصول، بمؤقّت وترتيب عشوائي جديد كل مرة.
            </p>
            {subjects.length === 0 ? (
              <p style={{ color: "#d7e6ff" }}>
                البنك لسه مفيهوش أسئلة — اعمل كويز من مذكراتك الأول، وأسئلته بتتحفظ في البنك وتفتح الجولات.
              </p>
            ) : (
              <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "center" }}>
                <label htmlFor="round-subject" className="sr-only">اختار المادة</label>
                <select
                  id="round-subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  style={{ borderRadius: 11, padding: ".65rem .9rem", border: 0, fontWeight: 700 }}
                >
                  {subjects.map((item) => (
                    <option key={item.subject} value={item.subject}>
                      {item.subject} ({toArabicDigits(item.count)} سؤال)
                    </option>
                  ))}
                </select>
                <button type="button" onClick={start} disabled={busy} className="btn white">
                  {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
                  ابدأ جولة الامتحان <DemoIcon name="flag" />
                </button>
              </div>
            )}
          </section>
          <div className="metrics mt">
            <div className="metric">
              <span className="k"><DemoIcon name="doc" /> جولات باقية النهاردة</span>
              <div className="v num">{remaining === null ? "∞" : toArabicDigits(remaining)}</div>
              <span className="d muted">باقتك: {planLabel}</span>
            </div>
            <div className="metric">
              <span className="k"><DemoIcon name="database" /> مواد متاحة</span>
              <div className="v num">{toArabicDigits(subjects.length)}</div>
              <span className="d muted">من مواد مسارك</span>
            </div>
            <div className="metric">
              <span className="k"><DemoIcon name="clock" /> ترتيب الأسئلة</span>
              <div className="v" style={{ fontSize: "1.1rem", paddingTop: ".4rem" }}>عشوائي</div>
              <span className="d muted">جديد كل جولة، ثابت جواها</span>
            </div>
            <div className="metric">
              <span className="k"><DemoIcon name="target" /> النتيجة</span>
              <div className="v" style={{ fontSize: "1.1rem", paddingTop: ".4rem" }}>فورية</div>
              <span className="d muted">والأخطاء بتروح للمراجعة</span>
            </div>
          </div>
        </>
      ) : (
        <div className="grid" style={{ gap: ".9rem" }}>
          <div
            className="bar"
            role="progressbar"
            aria-valuenow={Object.keys(answers).length}
            aria-valuemin={0}
            aria-valuemax={round.questions.length}
            aria-label="الأسئلة اللي جاوبتها"
          >
            <div
              
              style={{ width: `${round.questions.length ? (Object.keys(answers).length / round.questions.length) * 100 : 0}%` }}
            />
          </div>
          <p className="small" style={{ fontWeight: 600 }}>
            جاوبت {toArabicDigits(Object.keys(answers).length)} من {toArabicDigits(round.questions.length)}
          </p>
          {round.questions.map((question, index) => (
            <fieldset key={question.id} className="card" style={{ border: 0 }}>
              <legend className="small muted" style={{ fontWeight: 700, padding: "0 .3rem" }}>
                سؤال {toArabicDigits(index + 1)} من {toArabicDigits(round.questions.length)}
              </legend>
              <p style={{ fontSize: "1.15rem", fontWeight: 700, lineHeight: 1.8, marginBottom: "1rem", wordBreak: "break-word" }}>{question.question}</p>
              <div className="grid" style={{ gap: ".7rem" }}>
                {question.options.map((option, optionIndex) => {
                  const selected = answers[String(question.id)] === optionIndex;
                  return (
                  <label
                    key={optionIndex}
                    data-state={selected ? "selected" : undefined}
                    className={`opt${selected ? " sel" : ""}`} style={{ cursor: "pointer", display: "flex" }}
                  >
                    <input
                      type="radio"
                      name={`q-${question.id}`}
                      checked={selected}
                      onChange={() =>
                        setAnswers((prev) => ({ ...prev, [String(question.id)]: optionIndex }))
                      }
                      className="sr-only"
                    />
                    <span className="letter" aria-hidden="true">
                      {["أ", "ب", "ج", "د", "هـ", "و"][optionIndex] ?? optionIndex + 1}
                    </span>
                    <span style={{ wordBreak: "break-word" }}>{option}</span>
                  </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <button type="button" onClick={submit} disabled={busy} className="btn teal block">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            سلّم الجولة
          </button>
        </div>
      )}
    </div>
  );
}
