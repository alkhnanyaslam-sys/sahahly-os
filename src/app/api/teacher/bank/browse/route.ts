import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { hiddenSourceBooks, inList } from "@/lib/source-books";
import { gradeScopeOrFilters } from "@/lib/question-grade-core";
import { contentLanguageOf } from "@/lib/question-language-core";
import {
  resolveLockedTeacherSubject,
  resolvePartialSelection,
  subjectLockError,
} from "@/lib/teacher-subject-lock";
import {
  cleanPartialLabel,
  parseTeacherBankScope,
  partialSelectionOrFilter,
} from "@/lib/teacher-bank-core";
import { buildExplanation } from "@/lib/explanation-core";

export const runtime = "nodejs";

/**
 * بنك أسئلة المدرس: قراءة بس، ومقفول على مادته بس.
 *
 * قاعدة إسلام: «مدرس اختار مادة مفيش غير المادة دي بس جوه». المادة
 * من حساب المدرس، وطلب مادة تانية 403، والتصفح في نطاق
 * صف/نظام/شعبة واحد وبلغة المادة، والجزئيات اختيار متعدد مدمج
 * من القايمة النظيفة. الصفوف اللي من غير إجابة مش بتظهر. المدرس
 * بيشوف الاختيارات والصح والشرح المضمون (buildExplanation) عشان
 * يراجع قبل ما يختار، لكن اسم المصدر وكتابه ورابطه وصفحته ما
 * بيطلعوش في الرد أبدًا — نوع المصدر بس لوسم الإجابة.
 */
export async function GET(request: Request) {
  let auth;
  try {
    auth = await requireApiAuth("exam_generator.use");
  } catch (error) {
    const response = authErrorResponse(error);
    if (response) return response;
    return Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
  }
  if (auth.readOnly) {
    return Response.json({ error: "التجربة خلصت أو الاشتراك انتهى." }, { status: 403 });
  }

  const url = new URL(request.url);
  const stage = (url.searchParams.get("stage") ?? "").trim();
  if (stage && stage !== "secondary") {
    return Response.json(
      { error: "بنك المدرس للمرحلة الثانوية في مادتك بس، ومفيش مرحلة تانية جواه." },
      { status: 403 }
    );
  }
  const scope = parseTeacherBankScope({
    grade: url.searchParams.get("grade"),
    system: url.searchParams.get("system"),
    track: url.searchParams.get("track"),
  });
  if (!scope) {
    return Response.json({ error: "الصف أو النظام أو الشعبة مش مظبوطين." }, { status: 400 });
  }
  const format = (url.searchParams.get("format") ?? "").trim();
  const officialOnly = url.searchParams.get("official_only") === "1";
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const limit = Math.min(100, Math.max(10, Number(url.searchParams.get("limit") ?? 30) || 30));
  const offset = Math.min(100_000, Math.max(0, Math.floor(Number(url.searchParams.get("offset") ?? 0) || 0)));
  const partialIds = (url.searchParams.get("partial_ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 40);
  // مفتاح درس خام من عميل قديم: بيتحقق إنه جوه مادة المدرس ونطاقه
  // بالاستعلام نفسه تحت، فمش بيفتح مادة ولا صف تاني.
  const legacyLessonKey = (url.searchParams.get("lesson_key") ?? "").trim();

  const admin = createAdminClient();
  const lockedSubject = await resolveLockedTeacherSubject(admin, auth.teacherId);
  const lockError = subjectLockError(lockedSubject, url.searchParams.get("subject"));
  if (lockError) return lockError;
  const subject = lockedSubject as string;

  let lessonKeys: string[] = [];
  let topics: string[] = [];
  let understanding: string | null = null;
  if (partialIds.length > 0) {
    const resolved = await resolvePartialSelection(admin, {
      subject,
      scope,
      teacherUserId: auth.userId,
      partialIds,
    });
    if (!resolved.ok) return resolved.response;
    lessonKeys = resolved.selection.lessonKeys;
    // رياضيات اختيارها بالموضوعات (lesson_key فاضي): تجاهلها كان
    // بيخلي اختيار جزئية يرجّع البنك كله من غير فلتر.
    topics = resolved.selection.topics;
    understanding = resolved.selection.understanding;
  }

  // نفس بوابات الورقة: كتاب مقفول serving أو صف محجوب/مرفوض/محجور الشكل
  // ما يظهرش للمدرس على إنه جاهز. فشل قراءة البوابة بيقفل (fail-closed).
  let hidden: string[];
  try {
    hidden = await hiddenSourceBooks(admin);
  } catch {
    return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 503 });
  }
  const language = contentLanguageOf(subject);
  const COLUMNS =
    "id, subject, grade, system, track, lesson_key, topic, format, question, marks, answer_status, source, options, correct_index, model_answer, explanation, has_figure, figures, language, check_status, cross_confirmed_by, needs_figure";
  const buildQuery = (columns: string, withCount = false) => {
    let query = admin
      .from("question_bank")
      .select(columns, withCount ? { count: "exact" } : undefined)
      .eq("subject", subject)
      .or(`language.is.null,language.eq.${language}`)
      .not("model_answer", "is", null)
      .or("row_state.is.null,row_state.eq.ready")
      .eq("figure_quarantined", false)
      .or("preferred.is.null,preferred.eq.true")
      .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
      .or("answer_confirmed.is.null,answer_confirmed.eq.true")
      .not("key_multi", "is", true)
      .or(hidden.length > 0 ? `source_book.is.null,source_book.not.in.${inList(hidden)}` : "source_book.not.is.null,source_book.is.null");
    for (const filter of gradeScopeOrFilters(scope)) query = query.or(filter);
    // المنشور العام + أسئلة المدرس نفسه المحجوزة للمراجعة (له وحده).
    query = officialOnly
      ? query.eq("answer_status", "official")
      : query.or(
          `answer_status.in.(official,derived,published_third_party),and(answer_status.eq.held,source.eq.teacher_entry,updated_by.eq.teacher:${auth.userId})`
        );
    if (format) query = query.eq("format", format);
    if (search) {
      // بحث نصي في السؤال؛ رموز PostgREST/ILIKE بتتهرّب عشان البحث ما يتحولش لفلتر.
      const escaped = search.replace(/[%_\\]/g, "\\$&");
      query = query.ilike("question", `%${escaped}%`);
    }
    return query;
  };

  // اختيار جزئيات كبيرة (بند مطوي بموضوعات كتير) ما يتحطش في
  // شرط واحد: الرابط بيعدّي حد الخادم ويرجع 500. فوق ٥٠ قيمة
  // بنجيب المعرفات على دفعات وندمجها بلا تكرار، والعدد والصفحة
  // من الدمج نفسه فمفيش صف بيضيع ولا بيتحسب مرتين.
  const selectionValues = [
    ...lessonKeys.map((value) => ({ kind: "key" as const, value })),
    ...topics.map((value) => ({ kind: "topic" as const, value })),
  ];
  let data: unknown[] | null = null;
  let count: number | null = null;
  if (selectionValues.length <= 50) {
    let query = buildQuery(COLUMNS, true)
      .order("id", { ascending: true })
      .range(offset, offset + limit - 1);
    const selectionFilter = partialSelectionOrFilter(lessonKeys, topics);
    if (selectionFilter) query = query.or(selectionFilter);
    else if (legacyLessonKey) query = query.eq("lesson_key", legacyLessonKey);
    const result = await query;
    if (result.error) {
      return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 500 });
    }
    data = result.data as unknown[] | null;
    count = result.count;
  } else {
    const chunks: { keys: string[]; topics: string[] }[] = [];
    for (let i = 0; i < selectionValues.length; i += 50) {
      const slice = selectionValues.slice(i, i + 50);
      chunks.push({
        keys: slice.filter((item) => item.kind === "key").map((item) => item.value),
        topics: slice.filter((item) => item.kind === "topic").map((item) => item.value),
      });
    }
    const idByKey = new Map<string, unknown>();
    for (let start = 0; start < chunks.length; start += 6) {
      const batches = await Promise.all(
        chunks.slice(start, start + 6).map(async (chunk) => {
          const filter = partialSelectionOrFilter(chunk.keys, chunk.topics);
          const ids: unknown[] = [];
          for (let from = 0; ; from += 1000) {
            let query = buildQuery("id")
              .order("id", { ascending: true })
              .range(from, from + 999);
            if (filter) query = query.or(filter);
            const result = await query;
            if (result.error) throw new Error(result.error.message);
            const rows = (result.data ?? []) as unknown as { id: unknown }[];
            ids.push(...rows.map((row) => row.id));
            if (rows.length < 1000) break;
          }
          return ids;
        })
      ).catch(() => null);
      if (!batches) {
        return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 500 });
      }
      for (const ids of batches) {
        for (const id of ids) idByKey.set(String(id), id);
      }
    }
    const sortedIds = [...idByKey.values()].sort((a, b) => {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      return String(a).localeCompare(String(b));
    });
    count = sortedIds.length;
    const pageIds = sortedIds.slice(offset, offset + limit);
    if (pageIds.length === 0) {
      data = [];
    } else {
      const result = await buildQuery(COLUMNS)
        .in("id", pageIds as never[])
        .order("id", { ascending: true });
      if (result.error) {
        return Response.json({ error: "مقدرناش نقرا البنك دلوقتي. جرّب تاني." }, { status: 500 });
      }
      data = result.data as unknown[] | null;
    }
  }

  const raw = (data ?? []) as unknown as Record<string, unknown>[];
  const rows = raw.map((r) => {
    const options = (Array.isArray(r.options) ? (r.options as unknown[]) : []).map((option) =>
      String(option ?? "")
    );
    const correctIndex = typeof r.correct_index === "number" ? r.correct_index : null;
    const source = typeof r.source === "string" ? r.source : null;
    return {
      id: r.id,
      subject: r.subject,
      grade: (r.grade as number | null) ?? null,
      system: (r.system as string | null) ?? null,
      track: (r.track as string | null) ?? null,
      // اسم الجزئية النظيف بس؛ المفتاح الخام فيه اسم مصدر/نموذج.
      partial_label: cleanPartialLabel(
        typeof r.lesson_key === "string" ? r.lesson_key : null,
        typeof r.topic === "string" ? r.topic : null
      ),
      format: r.format,
      question: r.question,
      marks: r.marks,
      answer_status: r.answer_status,
      // نوع المصدر لوسم الإجابة بس، مش اسمه.
      source:
        source === "teacher_entry"
          ? "teacher_entry"
          : source && /وزار|moe\.gov|ministry/i.test(source)
            ? "ministry"
            : "published",
      options,
      options_count: options.length,
      correct_index: correctIndex,
      // شرح مضمون غير فارغ وحرفه مطابق للصح، حتى لو صف البنك
      // ناقص — من غير ما نكتب في البنك ولا نكشف مصدره.
      explanation: buildExplanation({
        explanation: (r.explanation as string | null) ?? null,
        modelAnswer: (r.model_answer as string | null) ?? null,
        options,
        correctIndex,
        topic: (r.topic as string | null) ?? null,
        subject: (r.subject as string | null) ?? subject,
        format: (r.format as string | null) ?? null,
      }).text,
      language: (r.language as string | null) ?? null,
      check_status: (r.check_status as string | null) ?? null,
      cross_confirmed: typeof r.cross_confirmed_by === "string" && r.cross_confirmed_by.trim().length > 0,
      needs_figure: r.needs_figure === true,
      has_figure: r.has_figure === true,
      figures_count: Array.isArray(r.figures) ? (r.figures as unknown[]).length : 0,
    };
  });

  return Response.json({
    ok: true,
    subject,
    scope,
    understanding,
    total: count ?? rows.length,
    offset,
    limit,
    has_more: offset + rows.length < (count ?? rows.length),
    rows,
  });
}
