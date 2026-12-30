/**
 * استيراد أسئلة الاختبار اللي المدرس بيكتبها بنفسه.
 *
 * مفيش توليد هنا ومفيش ذكاء اصطناعي: النص اللي المدرس كتبه بيتحوّل لصفوف،
 * وأي سطر مش مفهوم بيترجع كخطأ بدل ما يتخمّن.
 *
 * صيغة اللصق:
 *   س: نص السؤال
 *   أ) خيار
 *   ب) خيار *
 *   ج) خيار
 *   (سطر فاضي بين كل سؤال والتاني، والنجمة في آخر الخيار الصح)
 *
 * صيغة CSV: question,option1,option2,option3,option4,correct,points
 *
 * سؤال مقالي في اللصق (المدرس يصححه بنفسه، درجته بين قوسين معقوفين):
 *   مقالي: اشرح قانون نيوتن الثاني مع مثال [5]
 */

export interface ImportedQuestion {
  prompt: string;
  options: string[];
  correct_index: number | null;
  points: number;
  question_type: "mcq" | "essay";
  model_answer?: string | null;
  /** شرح الإجابة اللي هيشوفه الطالب بعد التسليم/الاعتماد. */
  explanation?: string | null;
  bank_question_id?: string | null;
}

export interface ImportResult {
  questions: ImportedQuestion[];
  errors: string[];
}

const QUESTION_START = /^\s*(?:س\s*[:.\)\-]|(?:\d{1,3})\s*[\).\-])\s*(.*)$/;
const OPTION_START = /^\s*(?:[-*•·]|[أ-يa-zA-Z]\s*[\).\-]|\(?[1-9]\))\s*(.*)$/;
const CORRECT_MARK = /\s*\*\s*$/;
const ESSAY_START = /^\s*(?:مقالي|essay)\s*[:\-]\s*(.*)$/i;
const ESSAY_POINTS = /\[\s*(\d+(?:\.\d+)?)\s*\]\s*$/;
const MODEL_START = /^\s*(?:موديل|نموذج الإجابة|نموذج الاجابة|model answer)\s*[:\-]\s*(.*)$/i;
const EXPLANATION_START = /^\s*(?:شرح|تفسير|explanation)\s*[:\-]\s*(.*)$/i;

const MAX_QUESTIONS = 200;
const MAX_PROMPT = 1000;
const MAX_OPTION = 400;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** لصق نص: بلوك لكل سؤال. */
export function parsePastedQuestions(raw: string): ImportResult {
  const lines = (raw ?? "").replace(/\r\n?/g, "\n").split("\n");
  const questions: ImportedQuestion[] = [];
  const errors: string[] = [];

  let prompt: string | null = null;
  let essayPoints: number | null = null;
  let options: { text: string; correct: boolean }[] = [];
  let modelAnswer: string | null = null;
  let explanation: string | null = null;
  let startLine = 0;

  const flush = (endLine: number) => {
    if (prompt === null) return;
    const label = `السؤال اللي بيبدأ في السطر ${startLine}`;
    if (essayPoints !== null) {
      const pointsMatch = prompt.match(ESSAY_POINTS);
      const points = pointsMatch ? Number(pointsMatch[1]) : essayPoints;
      const text = clean(prompt.replace(ESSAY_POINTS, ""));
      if (!text) {
        errors.push(`${label}: السؤال المقالي فاضي.`);
      } else if (text.length > MAX_PROMPT) {
        errors.push(`${label}: نص السؤال أطول من ${MAX_PROMPT} حرف.`);
      } else if (!(points > 0) || points > 1000) {
        errors.push(`${label}: درجة المقالي لازم تكون أكبر من صفر. اكتبها كده [5].`);
      } else if (options.length > 0) {
        errors.push(`${label}: السؤال المقالي ملوش خيارات. شيل سطور الخيارات أو خلّيه سؤال اختياري.`);
      } else {
        questions.push({ prompt: text, options: [], correct_index: null, points, question_type: "essay", model_answer: modelAnswer, explanation });
      }
    } else if (options.length < MIN_OPTIONS) {
      errors.push(`${label}: محتاج ${MIN_OPTIONS} خيارات على الأقل، لقيت ${options.length}.`);
    } else if (options.length > MAX_OPTIONS) {
      errors.push(`${label}: ${options.length} خيارات، والحد ${MAX_OPTIONS}.`);
    } else {
      const correct = options
        .map((option, index) => (option.correct ? index : -1))
        .filter((index) => index >= 0);
      if (correct.length === 0) {
        errors.push(`${label}: مفيش خيار معلّم صح. حط * في آخر الخيار الصح.`);
      } else if (correct.length > 1) {
        errors.push(`${label}: فيه ${correct.length} خيارات معلّمة صح، والصح واحد بس.`);
      } else if (!prompt.trim()) {
        errors.push(`${label}: السؤال فاضي.`);
      } else if (prompt.length > MAX_PROMPT) {
        errors.push(`${label}: نص السؤال أطول من ${MAX_PROMPT} حرف.`);
      } else {
        questions.push({
          prompt: prompt.trim(),
          options: options.map((option) => option.text),
          correct_index: correct[0],
          points: 1,
          question_type: "mcq",
          model_answer: modelAnswer,
          explanation,
        });
      }
    }
    void endLine;
    prompt = null;
    essayPoints = null;
    options = [];
    modelAnswer = null;
    explanation = null;
  };

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    if (!line.trim()) {
      flush(lineNumber);
      return;
    }

    const modelMatch = line.match(MODEL_START);
    if (modelMatch && prompt !== null) {
      modelAnswer = clean(modelMatch[1] ?? "") || null;
      return;
    }
    const explanationMatch = line.match(EXPLANATION_START);
    if (explanationMatch && prompt !== null) {
      explanation = clean(explanationMatch[1] ?? "") || null;
      return;
    }
    const essayMatch = line.match(ESSAY_START);
    if (essayMatch) {
      flush(lineNumber);
      prompt = clean(essayMatch[1] ?? "");
      essayPoints = 1;
      startLine = lineNumber;
      return;
    }
    const questionMatch = line.match(QUESTION_START);
    const optionMatch = !questionMatch ? line.match(OPTION_START) : null;

    if (questionMatch && !optionMatch) {
      flush(lineNumber);
      prompt = clean(questionMatch[1] ?? "");
      startLine = lineNumber;
      return;
    }

    if (optionMatch && prompt !== null) {
      const text = optionMatch[1] ?? "";
      const isCorrect = CORRECT_MARK.test(text);
      const body = clean(text.replace(CORRECT_MARK, ""));
      if (!body) {
        errors.push(`السطر ${lineNumber}: خيار فاضي.`);
        return;
      }
      if (body.length > MAX_OPTION) {
        errors.push(`السطر ${lineNumber}: الخيار أطول من ${MAX_OPTION} حرف.`);
        return;
      }
      options.push({ text: body, correct: isCorrect });
      return;
    }

    // سطر مكمّل للسؤال (السؤال مكتوب على أكتر من سطر) قبل ما تبدأ الخيارات.
    if (prompt !== null && options.length === 0) {
      prompt = clean(`${prompt} ${line}`);
      return;
    }

    errors.push(`السطر ${lineNumber}: مش فاهم السطر ده: «${clean(line).slice(0, 60)}».`);
  });

  flush(lines.length + 1);

  if (questions.length > MAX_QUESTIONS) {
    errors.push(`عدد الأسئلة ${questions.length}، والحد ${MAX_QUESTIONS} في الورقة الواحدة.`);
  }

  return { questions: questions.slice(0, MAX_QUESTIONS), errors };
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

/** CSV: question,option1..optionN,correct,points[,explanation,model_answer] */
export function parseCsvQuestions(raw: string): ImportResult {
  const lines = (raw ?? "").replace(/\r\n?/g, "\n").split("\n").filter((line) => line.trim());
  const questions: ImportedQuestion[] = [];
  const errors: string[] = [];

  if (lines.length === 0) return { questions, errors: ["الملف فاضي."] };

  const header = splitCsvLine(lines[0]).map((cell) => cell.toLowerCase());
  const hasHeader =
    header.includes("question") || header.includes("السؤال") || header.includes("prompt");
  const start = hasHeader ? 1 : 0;

  if (hasHeader) {
    const optionColumns = header.filter((cell) => cell.startsWith("option") || cell.startsWith("خيار"));
    if (optionColumns.length < MIN_OPTIONS) {
      errors.push("الملف محتاج عمودين خيارات على الأقل (option1, option2).");
      return { questions, errors };
    }
  }

  // أعمدة الشرح/النموذج بالاسم من سطر العناوين، وبتتشال من الخلايا
  // قبل الحكم الموضعي على correct/points عشان ما تتلخبطش مع خيار.
  const explanationColumn = hasHeader
    ? header.findIndex((cell) => ["explanation", "شرح", "تفسير"].includes(cell))
    : -1;
  const modelColumn = hasHeader
    ? header.findIndex((cell) => ["model_answer", "model", "موديل", "نموذج الإجابة"].includes(cell))
    : -1;

  for (let i = start; i < lines.length; i += 1) {
    const rawCells = splitCsvLine(lines[i]);
    const explanation =
      explanationColumn >= 0 ? clean(rawCells[explanationColumn] ?? "") || null : null;
    const modelAnswer = modelColumn >= 0 ? clean(rawCells[modelColumn] ?? "") || null : null;
    const cells = rawCells.filter(
      (_, index) => index !== explanationColumn && index !== modelColumn
    );
    const label = `السطر ${i + 1}`;
    if (cells.length < 3) {
      errors.push(`${label}: محتاج السؤال وخيارين على الأقل.`);
      continue;
    }
    const prompt = cells[0];
    let correctRaw = "";
    let points = 1;
    let optionCells = cells.slice(1);

    // آخر عمودين ممكن يكونوا correct و points
    const tail = optionCells[optionCells.length - 1];
    const tailBefore = optionCells[optionCells.length - 2];
    if (tailBefore !== undefined && /^[1-9]$|^[أ-يa-zA-Z]$/.test(tailBefore) && !Number.isNaN(Number(tail))) {
      points = Number(tail) > 0 ? Number(tail) : 1;
      correctRaw = tailBefore;
      optionCells = optionCells.slice(0, -2);
    } else if (tail !== undefined) {
      correctRaw = tail;
      optionCells = optionCells.slice(0, -1);
    }

    const options = optionCells.map(clean).filter(Boolean);
    if (!prompt.trim()) {
      errors.push(`${label}: السؤال فاضي.`);
      continue;
    }
    if (options.length < MIN_OPTIONS) {
      errors.push(`${label}: ${options.length} خيارات، والحد الأدنى ${MIN_OPTIONS}.`);
      continue;
    }

    let correctIndex = -1;
    const asNumber = Number(correctRaw);
    if (!Number.isNaN(asNumber) && asNumber >= 1) {
      correctIndex = asNumber - 1;
    } else if (correctRaw.length === 1) {
      const letter = correctRaw.trim();
      const arabic = "أبجد";
      const latin = "ABCD";
      const arabicIndex = arabic.indexOf(letter);
      const latinIndex = latin.indexOf(letter.toUpperCase());
      correctIndex = arabicIndex >= 0 ? arabicIndex : latinIndex;
    }
    if (correctIndex < 0 || correctIndex >= options.length) {
      errors.push(`${label}: عمود الإجابة الصح مش واضح («${correctRaw}»). اكتب رقم الخيار 1..${options.length}.`);
      continue;
    }

    questions.push({
      prompt: prompt.trim(),
      options,
      correct_index: correctIndex,
      points,
      question_type: "mcq",
      model_answer: modelAnswer,
      explanation,
    });
  }

  if (questions.length > MAX_QUESTIONS) {
    errors.push(`عدد الأسئلة ${questions.length}، والحد ${MAX_QUESTIONS} في الورقة الواحدة.`);
  }

  return { questions: questions.slice(0, MAX_QUESTIONS), errors };
}
