/**
 * "No verdict" must not print. The checker is stubbed to fail (503); the
 * questions are conceptual (no numbers), so the arithmetic gate sends them to
 * the independent checker - and that checker never answers.
 * Expected: every question held for review, none left printable.
 *
 * Usage: npx tsx scripts/bench/no-verdict-cases.ts
 */
import { generateParallelExams } from "@/lib/gemini";

const exam = {
  title: "فيزياء - الكهربية",
  coverage_note: "",
  header: { school: "", term: "", class_name: "الصف الأول الثانوي", subject: "الفيزياء", duration: "", date: "", extra_lines: [] },
  models: [
    {
      label: "أ",
      questions: [
        { number: 1, text: "اذكر المصطلح العلمي الدال على النسبة بين تيار المجمع وتيار القاعدة.", marks: 2, answer: "معامل التكبير", solution_steps: "النسبة بين تيار المجمع وتيار القاعدة تسمى معامل التكبير." },
        { number: 2, text: "علل: يستخدم مضاعف الجهد مع الجلفانومتر.", marks: 2, answer: "لقياس فرق جهد أكبر", solution_steps: "مضاعف الجهد يوصل على التوالي لتحمل فرق جهد أكبر." },
      ],
    },
  ],
};

function geminiText(text: string) {
  return {
    candidates: [{ content: { parts: [{ text }], role: "model" }, finishReason: "STOP", index: 0 }],
    usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 },
  };
}

let call = 0;
(globalThis as unknown as { fetch: unknown }).fetch = async () => {
  call += 1;
  if (call === 1) return new Response(JSON.stringify(geminiText(JSON.stringify(exam))), { status: 200, headers: { "content-type": "application/json" } });
  return new Response(JSON.stringify({ error: { code: 503, message: "high demand", status: "UNAVAILABLE" } }), {
    status: 503,
    headers: { "content-type": "application/json" },
  });
};

async function main() {
  const res = await generateParallelExams({ sourceText: "امتحان فيزياء", subject: "الفيزياء", modelsCount: 1 });
  const statuses = res.models[0].questions.map((q) => q.check_status);
  const notes = res.models[0].questions.map((q) => q.check_note);
  console.log("statuses:", JSON.stringify(statuses));
  console.log("stats:", JSON.stringify(res.check_stats));
  console.log("note[0]:", notes[0]);
  const printable = res.models[0].questions.filter((q) => q.check_status !== "needs_review").length;
  console.log(printable === 0 ? "PASS: nothing printable without a verdict" : `FAIL: ${printable} question(s) would print unverified`);
  // كود الخروج لازم يعكس الحكم، وإلا المشغّل (test:bench) هيعدّي فشل صامت.
  return printable === 0 ? 0 : 1;
}
main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
