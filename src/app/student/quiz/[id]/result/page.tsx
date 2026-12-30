import { Confetti } from "@/components/magic/Magic";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/student-auth";
import { formatPercentAr, toArabicDigits } from "@/lib/utils";
import { bidi } from "@/lib/text-dir";
import QuizCoach from "@/components/student/QuizCoach";
import ShareAchievement from "@/components/student/ShareAchievement";
import { PageShell, SectionTitle } from "@/components/student/StudentUI";
import StudentSections from "@/components/student/StudentSections";
import { isolateNotation } from "@/lib/text-dir";
import { subjectLabel } from "@/lib/utils";
import { figurePathsInQuestions, figuresFor, signFigurePaths } from "@/lib/quiz-figures";
import { resolveCorrectIndex } from "@/lib/answer-index";
import { buildExplanation, isAdequateExplanation } from "@/lib/explanation-core";
import { ResultRing } from "@/components/student/DemoBodies";
import DemoIcon from "@/components/student/DemoIcon";

export const dynamic = "force-dynamic";

const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح", "ط", "ي"];

interface Question {
  id: number;
  format?: string;
  question: string;
  options: string[];
  passage?: string | null;
  /** أشكال مقصوصة من صفحة المصدر: مسارات في bucket خاص، مش روابط. */
  figures?: { path?: string }[];
}
interface AnswerKeyItem {
  id: number;
  format?: string;
  correct_index: number | null;
  explanation: string;
  model_answer?: string;
  marks?: number | null;
  /** كل الخيارات اللي بتتحسب صح في الصف ده. الغياب = الخيار المخزّن لوحده. */
  accepted_indices?: number[] | null;
  /** الصف اللي السؤال جاي منه: الشرح الناقص في مفتاح قديم بيتقري منه. */
  bank_row_id?: string | null;
  explanation_source?: string | null;
}

export default async function QuizResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const student = await requireStudent();
  const { id } = await params;

  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const admin = createAdminClient();
  const { data: session } = await admin
    .from("quiz_sessions")
    .select("id, subject, topic, status, questions, answers, score, num_questions")
    .eq("id", id)
    .eq("user_id", student.userId)
    .maybeSingle();

  if (!session) notFound();

  // الإجابات الصحيحة لا تُعرض إلا بعد انتهاء الكويز
  if (session.status !== "submitted" && session.status !== "expired") {
    redirect(`/student/quiz/${session.id}`);
  }

  const { data: keyRow } = await admin
    .from("quiz_answer_keys")
    .select("answer_key")
    .eq("session_id", session.id)
    .maybeSingle();

  const questions = (session.questions ?? []) as Question[];
  // المراجعة بتعرض السؤال تاني، فشكله بيتوقّع هنا كمان: التوقيع اللي حصل وقت
  // فتح الكويز عاش ساعة، والطالب بيرجع للصفحة دي بعدين.
  const signedFigures = await signFigurePaths(admin, figurePathsInQuestions(questions));
  const key = (keyRow?.answer_key ?? []) as AnswerKeyItem[];
  const answers = (session.answers ?? {}) as Record<string, number | string>;

  // مفتاح الكويز بيتكتب وقت التوليد. لو الشرح المخزّن فارغ/قصير/عام
  // بنقرا شرح البنك الحالي، وbuildExplanation بيضمن تفسيرًا غير فارغ
  // بعد التسليم وبيسقط أي شرح بيعلن حرف إجابة مخالف. قراءة بس.
  const missingExplanation = key
    .filter((item) => !isAdequateExplanation(item.explanation) && item.bank_row_id)
    .map((item) => item.bank_row_id as string);
  const explanationFromBank = new Map<string, { text: string; source: string | null; topic: string | null }>();
  if (missingExplanation.length > 0) {
    const { data: bankData } = await admin
      .from("question_bank")
      .select("id, explanation, explanation_source, topic")
      .in("id", [...new Set(missingExplanation)]);
    for (const row of (bankData ?? []) as Array<{
      id: string;
      explanation: string | null;
      explanation_source: string | null;
      topic: string | null;
    }>) {
      explanationFromBank.set(String(row.id), {
        text: String(row.explanation ?? "").trim(),
        source: row.explanation_source ?? null,
        topic: row.topic ?? null,
      });
    }
  }
  const rawExplanationFor = (item: AnswerKeyItem) => {
    const stored = (item.explanation ?? "").trim();
    const bank = explanationFromBank.get(item.bank_row_id ?? "");
    if (bank && isAdequateExplanation(bank.text) && !isAdequateExplanation(stored)) return bank;
    if (stored) return { text: stored, source: item.explanation_source ?? null, topic: bank?.topic ?? null };
    return bank ?? { text: "", source: null, topic: null };
  };

  // الدرجة المحفوظة درجات (سؤال بدرجتين بيتحسب اتنين)، فالمقام لازم يكون
  // مجموع درجات الاختيارات من المفتاح — مش عدد الأسئلة. قبل كده النتيجة
  // هنا ممكن تعدّي ١٠٠٪ وتختلف عن اللي شافها الطالب وقت التسليم.
  const mcqKey = key.filter((item) => (item.format ?? "mcq") === "mcq");
  const writtenCount = key.length - mcqKey.length;
  const total = mcqKey.reduce(
    (sum, item) => sum + (typeof item.marks === "number" && item.marks > 0 ? item.marks : 1),
    0
  ) || questions.length || session.num_questions;
  const score = session.score ?? 0;
  const percent = Math.min(100, Math.round((score / Math.max(1, total)) * 100));

  const shareText = `أنا ${student.fullName.split(" ")[0]}، جبت ${formatPercentAr(percent)} في كويز ${subjectLabel(session.subject)} على نظملي (${toArabicDigits(score)} من ${toArabicDigits(total)}). كمّل رحلتك إنت كمان!`;

  return (
    <PageShell width="focus">
      <StudentSections variant="bar" />
      <div className="page-head">
        <div>
          <h1>نتيجة الاختبار <DemoIcon name="flag" /></h1>
          <p>
            {subjectLabel(session.subject)}
            {session.topic ? ` — ${session.topic}` : ""}
            {session.status === "expired" ? " (الوقت خلص)" : ""}
          </p>
        </div>
      </div>
      <section className="card" style={{ maxWidth: 820, margin: "0 auto", textAlign: "center" }} aria-label="إنجازك">
        <div style={{ display: "flex", justifyContent: "center" }}>
          <Confetti fire={percent >= 70} />
          <ResultRing percent={percent} />
        </div>
        <h2 style={{ fontSize: "1.4rem", fontWeight: 800, marginTop: ".8rem" }}>
          {percent >= 80
            ? "ممتاز! إنت ماشي زي الصاروخ"
            : percent >= 50
              ? "كويس جدًا! شوية مراجعة وهتبقى في القمة"
              : "بداية كويسة — راجع الأخطاء وحاول تاني، هتفرق"}
        </h2>
        <p className="muted">
          جاوبت صح على <b className="num">{toArabicDigits(score)}</b> من{" "}
          <b className="num">{toArabicDigits(total)}</b>
          {writtenCount > 0 ? ` · وفيه ${toArabicDigits(writtenCount)} سؤال مكتوب تقيّمه بنفسك` : ""}
        </p>
        <div style={{ display: "flex", gap: ".7rem", justifyContent: "center", flexWrap: "wrap", marginTop: "1.3rem" }}>
          <Link href="/student/bank" className="btn teal" style={{ textDecoration: "none" }}>
            ↻ اختبار جديد
          </Link>
          <Link href="/student/mistakes" className="btn line" style={{ textDecoration: "none" }}>
            <DemoIcon name="target" /> راجع أخطائك
          </Link>
          <Link href="/student/today" className="btn line" style={{ textDecoration: "none" }}>
            ارجع للنهاردة
          </Link>
          <ShareAchievement text={shareText} />
        </div>
      </section>

      {/* المدرّس بيقعد هنا: التحليل بييجي لوحده، وكل سؤال في المراجعة ليه زرار
          يفتح سؤاله عنده، عشان الطالب يسأل عن غلطة وهو واقف عليها. */}
      <div className="mt">
        <QuizCoach
          quizId={id}
          items={questions.map((q, index) => ({
            number: index + 1,
            label: (q.question ?? "").slice(0, 60),
          }))}
        />
      </div>

      <div className="sec-title" style={{ maxWidth: 820, marginInline: "auto" }}><h2>مراجعة الإجابات</h2></div>
      <div className="grid" style={{ gap: ".8rem", maxWidth: 820, margin: "0 auto" }}>
        {questions.map((q, i) => {
          const k = key.find((x) => x.id === q.id);
          const chosen = answers[String(q.id)];
          const hasChosen = typeof chosen === "number";
          const isWritten = Boolean((k?.format ?? q.format) && (k?.format ?? q.format) !== "mcq");
          // نفس حكم التصحيح وقت التسليم: نص الإجابة والمجموعة المقبولة،
          // مش الرقم المخزّن لوحده.
          const resolved = k
            ? resolveCorrectIndex({
                options: q.options ?? [],
                answerText: k.model_answer ?? "",
                stored: k.correct_index,
                acceptedIndices: k.accepted_indices ?? null,
              })
            : null;
          const correct = hasChosen && Boolean(resolved?.accepted.includes(chosen as number));
          const figures = figuresFor(q.figures, signedFigures);
          return (
            <section key={q.id} className="card">
              <div style={{ display: "flex", gap: ".6rem", alignItems: "center" }}>
                <span className={`pill ${correct ? "green" : "rose"}`}>{correct ? "✓ صح" : "✗ غلط"}</span>
                <b>سؤال {toArabicDigits(i + 1)}</b>
              </div>
              <p style={{ fontWeight: 600, margin: ".6rem 0", wordBreak: "break-word" }}>
                {isolateNotation(q.question)}
              </p>
              {figures.figures.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {figures.figures.map((figure, figureIndex) => {
                    const href = figure.path
                      ? `/figure-viewer?path=${encodeURIComponent(figure.path)}`
                      : figure.url;
                    return (
                      <a
                        key={figureIndex}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-center"
                      >
                        <img
                          src={figure.url}
                          alt={`شكل السؤال ${toArabicDigits(i + 1)}`}
                          className="question-figure"
                        />
                      </a>
                    );
                  })}
                </div>
              ) : figures.figure_unavailable ? (
                <p role="alert" className="alert-warning mt-3">
                  شكل السؤال مش متاح دلوقتي.
                </p>
              ) : null}
              {q.passage ? (
                <p dir="ltr" className="mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-surface-muted px-3 py-2 text-left text-sm leading-7 text-ink-soft">
                  {q.passage}
                </p>
              ) : null}
              {isWritten ? (
                <div className="mt-3 space-y-2 text-sm leading-7">
                  <p className="whitespace-pre-wrap rounded-lg border border-line px-3 py-2 text-ink-soft">
                    {typeof chosen === "string" && chosen.trim() ? chosen : "ما كتبتش إجابة."}
                  </p>
                  {k?.model_answer ? (
                    <p className="whitespace-pre-wrap rounded-card px-3 py-2 text-ink-soft" style={{ backgroundColor: "var(--d-blue-soft)" }}>
                      <strong style={{ color: "var(--d-blue-d)" }}>الإجابة: </strong>
                      {k.model_answer}
                    </p>
                  ) : null}
                </div>
              ) : (
              <ul className="mt-4 space-y-2.5">
                {q.options.map((opt, oi) => {
                  const accepted = resolved?.accepted ?? [];
                  const isAccepted = accepted.includes(oi);
                  const isChosen = hasChosen && oi === chosen;
                  return (
                  <li
                    key={oi}
                    data-state={isAccepted ? "correct" : isChosen ? "wrong" : undefined}
                    className="option"
                  >
                    <span className="letter" aria-hidden="true">{LETTERS[oi]}</span>
                    <span className="min-w-0 break-words">{opt}</span>
                    {/* اللون لوحده مابيتقراش للي مابيفرّقش بين الأحمر
                        والأخضر، ومابيتطبعش. الكلمة بتقول نفس الحاجة. */}
                    {isAccepted && isChosen ? (
                      <span className="ms-2 whitespace-nowrap text-xs font-bold">(إجابتك — صح)</span>
                    ) : isAccepted ? (
                      <span className="ms-2 whitespace-nowrap text-xs font-bold">(الإجابة الصحيحة)</span>
                    ) : isChosen ? (
                      <span className="ms-2 whitespace-nowrap text-xs font-bold">(إجابتك)</span>
                    ) : null}
                  </li>
                  );
                })}
              </ul>
              )}
              {!isWritten && !hasChosen ? (
                <p className="small" style={{ marginTop: ".5rem", fontWeight: 600 }}>ما جاوبتش على السؤال ده.</p>
              ) : null}
              {(() => {
                if (!k) return null;
                const raw = rawExplanationFor(k);
                const built = buildExplanation({
                  explanation: raw.text,
                  modelAnswer: k.model_answer ?? "",
                  options: q.options ?? [],
                  correctIndex: resolved?.index ?? k.correct_index,
                  chosenIndex: hasChosen ? (chosen as number) : null,
                  topic: raw.topic ?? session.topic,
                  subject: session.subject,
                  format: k.format ?? q.format ?? "mcq",
                });
                return (
                  <div className="explain"><b><DemoIcon name="spark" /> الشرح:</b>
                    <p>{isolateNotation(built.text)}</p>
                    {/* الشرح ده كلام الكتاب ولا كلامنا: الفرق بيتعرض للطالب. */}
                    {built.quality === "adequate" && raw.source === "printed_explanation" ? (
                      <p className="mt-1 text-xs text-ink-muted">شرح الكتاب</p>
                    ) : built.quality === "adequate" && raw.source === "ai_explanation" ? (
                      <p className="mt-1 text-xs text-ink-muted">شرح من إعداد المنصة</p>
                    ) : null}
                  </div>
                );
              })()}
            </section>
          );
        })}
      </div>

      {/* xAchievement الديمو: شاشة إنجاز قابلة للمشاركة بعد المراجعة */}
      <section
        className="card mt"
        id="x-achieve"
        style={{ maxWidth: 820, marginInline: "auto", textAlign: "center", border: "2px solid var(--d-amber)" }}
      >
        <span className="pill amber">
          <DemoIcon name="trophy" /> شاشة إنجاز قابلة للمشاركة
        </span>
        <h3 style={{ fontSize: "1.3rem", margin: ".6rem 0" }}>
          جبت {percent}٪ في {subjectLabel(session.subject)}!
        </h3>
        <p className="muted">
          نقاط الإنجاز: <b className="num">{score * 20}</b> نقطة <DemoIcon name="star" />
        </p>
        <div style={{ display: "flex", gap: ".55rem", justifyContent: "center", flexWrap: "wrap", marginTop: "1rem" }}>
          <ShareAchievement text={shareText} variant="achieve" />
        </div>
      </section>
    </PageShell>
  );
    }
