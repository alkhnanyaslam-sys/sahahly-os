import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import {
  validateQuestionInput,
  type QuestionInput,
} from "@/lib/owner-question-shared";
import {
  bankTable,
  guardOwnerApi,
  questionHash,
  questionRowFromInput,
} from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ROWS = 500;
const HOLD_REASON = "استيراد بانتظار المراجعة";

interface ImportRowResult {
  index: number;
  status: "inserted" | "duplicate" | "invalid";
  errors?: string[];
  id?: string;
}

function toInput(raw: Record<string, unknown>): QuestionInput {
  const text = (...keys: string[]) => {
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === "string" && value.trim()) return value;
      if (typeof value === "number") return String(value);
    }
    return "";
  };
  let options: string[] = [];
  if (Array.isArray(raw.options)) {
    options = raw.options.map((option) => String(option ?? ""));
  } else if (typeof raw.options === "string" && raw.options.trim()) {
    options = raw.options.split("|").map((option) => option.trim());
  } else {
    options = ["option_a", "option_b", "option_c", "option_d"]
      .map((key) => text(key))
      .filter(Boolean);
  }
  const correctRaw = raw.correct_index ?? raw.correctIndex;
  const correctIndex =
    typeof correctRaw === "number"
      ? correctRaw
      : typeof correctRaw === "string" && correctRaw.trim() !== ""
        ? Number(correctRaw)
        : null;
  return {
    subject: text("subject"),
    topic: text("topic"),
    level: text("level"),
    stage: text("stage"),
    format: text("format") || "mcq",
    language: text("language") || "ar",
    question: text("question"),
    options,
    correctIndex:
      correctIndex !== null && Number.isInteger(correctIndex) ? correctIndex : null,
    modelAnswer: text("model_answer", "modelAnswer"),
    explanation: text("explanation"),
    // بلا مصدر = مصدر مجهول (null)، مش «داخلي»: تسمية الاستيراد داخليًا
    // كانت تبيّض محتوى تجاريًا عند إلغاء الحجز لاحقًا.
    sourceBook: text("source_book", "sourceBook"),
    // الاستيراد دائمًا محجوز للمراجعة مهما كانت الحالة في الملف.
    answerStatus: "held",
    holdReason: HOLD_REASON,
  };
}

/**
 * استيراد CSV/JSON بعد معاينة الواجهة: تحقق بنيوي لكل صف، منع تكرار
 * question_hash (داخل الملف وضد البنك)، وإدخال held افتراضيًا للمراجعة.
 * dryRun=true يتحقق فقط من غير حفظ.
 */
export async function POST(request: Request) {
  const denied = await guardOwnerApi(request, { write: true, scope: "content.manage" });
  if (denied) return denied;

  let body: { rows?: unknown; dryRun?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }
  const rawRows = Array.isArray(body.rows) ? body.rows : [];
  if (rawRows.length === 0) return ownerJson({ error: "لا صفوف للاستيراد." }, 400);
  if (rawRows.length > MAX_ROWS)
    return ownerJson({ error: `الاستيراد بحد أقصى ${MAX_ROWS} سؤال في المرة.` }, 400);
  const dryRun = body.dryRun === true;

  const results: ImportRowResult[] = [];
  const candidates: { index: number; input: QuestionInput; hash: string }[] = [];
  const seenHashes = new Set<string>();

  rawRows.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") {
      results.push({ index, status: "invalid", errors: ["الصف مش كائن بيانات."] });
      return;
    }
    const input = toInput(raw as Record<string, unknown>);
    // الشرح مطلوب حتى للمحجوز المستورد حتى لا يدخل البنك ناقصًا صامتًا.
    const errors = validateQuestionInput(input);
    if (!input.explanation.trim()) errors.push("الشرح مطلوب في الاستيراد.");
    if (errors.length > 0) {
      results.push({ index, status: "invalid", errors });
      return;
    }
    const hash = questionHash(input.question);
    if (seenHashes.has(hash)) {
      results.push({ index, status: "duplicate", errors: ["مكرر داخل الملف نفسه."] });
      return;
    }
    seenHashes.add(hash);
    candidates.push({ index, input, hash });
  });

  const admin = createAdminClient();
  const existingHashes = new Set<string>();
  for (let start = 0; start < candidates.length; start += 200) {
    const chunk = candidates.slice(start, start + 200).map((candidate) => candidate.hash);
    const { data, error } = await bankTable(admin)
      .select("question_hash")
      .in("question_hash", chunk)
      .abortSignal(ownerTimeout(10000));
    if (error)
      return ownerJson({ error: "تعذّر فحص التكرار ضد البنك. لم يُحفظ شيء." }, 500);
    for (const row of (data ?? []) as { question_hash: string }[])
      existingHashes.add(row.question_hash);
  }

  const toInsert = candidates.filter((candidate) => {
    if (existingHashes.has(candidate.hash)) {
      results.push({
        index: candidate.index,
        status: "duplicate",
        errors: ["موجود في البنك بنفس النص."],
      });
      return false;
    }
    return true;
  });

  let inserted = 0;
  if (!dryRun && toInsert.length > 0) {
    const rows = toInsert.map((candidate) => ({
      ...questionRowFromInput(candidate.input),
      source: "owner_import",
    }));
    // دفعات صغيرة متسلسلة احترامًا لتشبع القاعدة.
    for (let start = 0; start < rows.length; start += 50) {
      const chunk = rows.slice(start, start + 50);
      const { data, error } = await bankTable(admin)
        .insert(chunk)
        .select("id")
        .abortSignal(ownerTimeout(15000));
      if (error) {
        await auditOwnerAction({
          action: "question.import",
          entityType: "question_bank",
          outcome: "partial_failure",
          details: { requested: rawRows.length, inserted },
        });
        return ownerJson(
          {
            error: `توقف الاستيراد بعد إدخال ${inserted} سؤال. راجع النتيجة وجرّب الباقي.`,
            inserted,
            results: results.sort((a, b) => a.index - b.index),
          },
          500
        );
      }
      const ids = Array.isArray(data) ? data : [];
      ids.forEach((row: { id: string }, offset: number) => {
        const candidate = toInsert[start + offset];
        if (candidate) results.push({ index: candidate.index, status: "inserted", id: row.id });
      });
      inserted += ids.length;
    }
  } else if (dryRun) {
    for (const candidate of toInsert)
      results.push({ index: candidate.index, status: "inserted" });
  }

  results.sort((a, b) => a.index - b.index);
  const summary = {
    total: rawRows.length,
    valid: toInsert.length,
    inserted: dryRun ? 0 : inserted,
    duplicates: results.filter((result) => result.status === "duplicate").length,
    invalid: results.filter((result) => result.status === "invalid").length,
  };

  if (!dryRun) {
    await auditOwnerAction({
      action: "question.import",
      entityType: "question_bank",
      details: summary,
    });
  }
  return ownerJson({ ok: true, dryRun, summary, results });
}
