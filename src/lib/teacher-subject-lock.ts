/**
 * حارس قفل مادة المدرس على الخادم — كل مسارات بنك المدرس
 * (browse/questions/lessons/paper) بتعدّي من هنا.
 *
 * المادة بتتقرا من صف المدرس نفسه، مش من الطلب: طلب مادة تانية
 * بيرجع 403، وطلب بلا مادة بيشتغل على مادة المدرس، ومدرس مادته
 * مش مسجلة/مش معروفة البنك مقفول عليه لحد ما تتسجل (fail-closed).
 * الجزئيات بتتحل من معرّفات أسمائها النظيفة لمفاتيحها الخام هنا
 * على الخادم بس، فالمفتاح الخام واسم المصدر ما بيطلعوش للواجهة.
 */
import { createAdminClient } from "@/lib/supabase/server";
import {
  hiddenSourceBooks,
  inList,
  regularStudentSourceFilter,
  studentSourceGate,
} from "@/lib/source-books";
import { gradeScopeOrFilters } from "@/lib/question-grade-core";
import { contentLanguageOf } from "@/lib/question-language-core";
import {
  groupTeacherBankPartials,
  lockedSubjectOf,
  matchFreeTextToPartials,
  subjectRequestAllowed,
  understandingLine,
  type TeacherBankPartial,
  type TeacherBankScope,
} from "@/lib/teacher-bank-core";

type Admin = ReturnType<typeof createAdminClient>;

export const NO_SUBJECT_MESSAGE =
  "مادة المدرس مش مسجلة في حسابك، فبنك الأسئلة مقفول لحد ما تتسجل.";

export function subjectLockMessage(lockedSubject: string): string {
  return `بنك الأسئلة بيشتغل على مادتك بس (${lockedSubject})، ومفيش مادة تانية جواه.`;
}

/** مادة المدرس المقفولة من صفّه هو، أو null لو مش مسجلة/مش معروفة. */
export async function resolveLockedTeacherSubject(
  admin: Admin,
  teacherId: string
): Promise<string | null> {
  const { data } = await admin
    .from("teachers")
    .select("subject")
    .eq("id", teacherId)
    .maybeSingle<{ subject: string | null }>();
  return lockedSubjectOf(data?.subject);
}

/**
 * بوابة المادة لأي طلب بنك: بترجع رد 403 جاهز لو المادة مش مسجلة
 * أو الطلب بيطلب مادة تانية، وnull لو الطلب على مادة المدرس.
 */
export function subjectLockError(
  lockedSubject: string | null,
  requested: string | null | undefined
): Response | null {
  if (!lockedSubject) {
    return Response.json({ error: NO_SUBJECT_MESSAGE }, { status: 403 });
  }
  if (!subjectRequestAllowed(lockedSubject, requested)) {
    return Response.json({ error: subjectLockMessage(lockedSubject) }, { status: 403 });
  }
  return null;
}

export interface PartialFetchOptions {
  subject: string;
  scope: TeacherBankScope;
  /** وضع المولّد: بوابة المصدر الموثّق ولغة صارمة زي بوابة المولّد. */
  generatorMode?: boolean;
  /** صاحب الأسئلة المحجوزة اللي بتظهر له هو بس بره المولّد. */
  teacherUserId?: string;
}

type PartialGroupRow = {
  lesson_key: string | null;
  topic: string | null;
  count?: number | null;
};

/** سقف PostgREST للصفحة الواحدة مهما كان الـlimit المطلوب. */
const PARTIAL_PAGE = 1000;
/** صفحات fallback بتتجاب مع بعض، مش ٢٣ طلب ورا بعض. */
const PARTIAL_PAGE_CONCURRENCY = 6;
/**
 * سقف أمان للـfallback بس: فوقه بنرمي بدل ما نرجّع قايمة مقطوعة
 * ساكتة (السقف القديم 20000 كان بيقطع رياضيات 22,090 فعلًا).
 */
const PARTIAL_FALLBACK_MAX_ROWS = 300_000;
/** كاش قصير: اختيار جزئية في browse/paper ما يعيدش مسح البركة. */
const PARTIAL_CACHE_TTL_MS = 30_000;
const partialCache = new Map<
  string,
  { expiresAt: number; promise: Promise<TeacherBankPartial[]> }
>();

function clonePartials(partials: TeacherBankPartial[]): TeacherBankPartial[] {
  return partials.map((partial) => ({
    ...partial,
    aliases: [...partial.aliases],
    lessonKeys: [...partial.lessonKeys],
    topics: [...partial.topics],
  }));
}

function isMissingRpc(error: { code?: string; message?: string }): boolean {
  // هجرة 078 لسه ما وصلتش البيئة: PostgREST بيقول الدالة مش في
  // الـschema cache. أي خطأ تاني بيترمي (fail-closed) مش fallback.
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    /teacher_bank_partial_groups/.test(error.message ?? "") &&
      /(does not exist|schema cache|not find)/i.test(error.message ?? "")
  );
}

/**
 * جزئيات مادة المدرس في نطاق صف/نظام/شعبة بعينه، بنفس بوابات
 * الورقة (كتاب مقفول ما يظهرش، لغة المادة بس، صف/نظام/شعبة بلا
 * خلط). الرد أسماء منهجية نظيفة مدمجة — بلا مفاتيح خام ولا مصادر.
 *
 * السبب الجذري لفراغ رياضيات: التصنيف هناك في `topic` و
 * `lesson_key` فاضي/مفتاح مصدر، والاستعلام القديم كان
 * `.not(lesson_key is null).order(lesson_key).limit(20000)` —
 * وPostgREST بيقطع عند 1000 صف مهما كان الـlimit، فأول 1000
 * بترتيب المفتاح كانوا مفاتيح مصادر بتتنضف لـnull والقايمة
 * ترجع فاضية رغم 22,090 سؤال في browse بعناوين نظيفة.
 *
 * الجلب دلوقتي تجميع في قاعدة البيانات (هجرة 078: GROUP BY
 * lesson_key, topic بعدّاد، بنفس البوابات) وترقيم كامل على
 * المجموعات نفسها، فمفيش سقف 1000/20000 بيقطع العدّادات ولا
 * جزئيات الذيل. لو الهجرة لسه ما اتطبقتش، fallback ترقيم كامل
 * بلا سقف صامت: صفحات 1000 بترتيب id (مفهرس) على دفعات
 * متوازية لحد صفحة ناقصة.
 */
export async function fetchTeacherBankPartials(
  admin: Admin,
  opts: PartialFetchOptions
): Promise<TeacherBankPartial[]> {
  const hidden = await hiddenSourceBooks(admin);
  const language = contentLanguageOf(opts.subject);
  const gate = opts.generatorMode ? await studentSourceGate(admin) : null;
  const regularAllowed = gate?.regularAllowed ?? [];
  // مفتاح الكاش بيضم بصمة البوابات: قفل كتاب أو فتح مصدر موثّق
  // ما يستناش انتهاء الكاش، وجزئيات مدرس (أسئلته المحجوزة له)
  // ما تتشاركش مع مدرس تاني.
  const cacheKey = [
    opts.subject,
    opts.scope.grade,
    opts.scope.system,
    opts.scope.track ?? "",
    opts.generatorMode ? "generator" : `teacher:${opts.teacherUserId ?? ""}`,
    [...hidden].sort().join("\u0001"),
    [...regularAllowed].sort().join("\u0001"),
  ].join("\u0000");
  const now = Date.now();
  const cached = partialCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return clonePartials(await cached.promise);
  }
  const promise = fetchTeacherBankPartialsUncached(admin, opts, {
    hidden,
    language,
    gate,
    regularAllowed,
  });
  partialCache.set(cacheKey, { expiresAt: now + PARTIAL_CACHE_TTL_MS, promise });
  // فشل ما يتخزنش: الطلب اللي بعده يعيد المحاولة من الأول.
  promise.catch(() => {
    if (partialCache.get(cacheKey)?.promise === promise) partialCache.delete(cacheKey);
  });
  if (partialCache.size > 64) {
    for (const [key, entry] of partialCache) {
      if (entry.expiresAt <= now) partialCache.delete(key);
    }
  }
  return clonePartials(await promise);
}

async function fetchTeacherBankPartialsUncached(
  admin: Admin,
  opts: PartialFetchOptions,
  gates: {
    hidden: string[];
    language: string;
    gate: Awaited<ReturnType<typeof studentSourceGate>> | null;
    regularAllowed: string[];
  }
): Promise<TeacherBankPartial[]> {
  const { hidden, language, gate, regularAllowed } = gates;
  const rpcArgs = {
    p_subject: opts.subject,
    p_grade: opts.scope.grade,
    p_system: opts.scope.system,
    p_track: opts.scope.track,
    p_language: language,
    p_strict_language: Boolean(opts.generatorMode),
    p_generator_mode: Boolean(opts.generatorMode),
    p_teacher_user_id: opts.teacherUserId ?? "",
    p_hidden: hidden,
    p_regular_allowed: regularAllowed,
  };
  const rpcPage = (from: number) =>
    (
      admin as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>
        ) => {
          range: (
            from: number,
            to: number
          ) => PromiseLike<{
            data: unknown;
            error: { code?: string; message?: string } | null;
          }>;
        };
      }
    )
      .rpc("teacher_bank_partial_groups", rpcArgs)
      .range(from, from + PARTIAL_PAGE - 1);
  const grouped: PartialGroupRow[] = [];
  let rpcMissing = false;
  let previousPageHead = "";
  for (let from = 0; ; from += PARTIAL_PAGE) {
    const { data, error } = await rpcPage(from);
    if (error) {
      if (from === 0 && isMissingRpc(error)) {
        rpcMissing = true;
        break;
      }
      throw new Error(error.message ?? "teacher_bank_partial_groups failed");
    }
    const batch = (data ?? []) as {
      lesson_key: string | null;
      topic: string | null;
      n: number | string;
    }[];
    // لو الخادم تجاهل Range ورجّع نفس الصفحة، التكرار ده كان
    // هيلف للأبد: بنكتشفه وبننزل للـfallback الكامل بدل كده.
    const pageHead = batch.length
      ? `${batch[0].lesson_key ?? ""}\u0000${batch[0].topic ?? ""}\u0000${batch[0].n}`
      : "";
    if (from > 0 && pageHead && pageHead === previousPageHead) {
      rpcMissing = true;
      grouped.length = 0;
      break;
    }
    previousPageHead = pageHead;
    for (const row of batch) {
      grouped.push({
        lesson_key: row.lesson_key,
        topic: row.topic,
        count: Number(row.n),
      });
    }
    if (batch.length < PARTIAL_PAGE) break;
  }
  if (!rpcMissing) return groupTeacherBankPartials(grouped);

  // Fallback قبل هجرة 078: ترقيم كامل على id، دفعات متوازية،
  // وبلا استبعاد lesson_key الفاضي (تصنيف رياضيات في topic).
  const allRows: PartialGroupRow[] = [];
  for (
    let batchStart = 0;
    ;
    batchStart += PARTIAL_PAGE * PARTIAL_PAGE_CONCURRENCY
  ) {
    if (batchStart > PARTIAL_FALLBACK_MAX_ROWS) {
      throw new Error("teacher bank partials pool exceeds safety cap");
    }
    const pages = await Promise.all(
      Array.from({ length: PARTIAL_PAGE_CONCURRENCY }, async (_, index) => {
        const from = batchStart + index * PARTIAL_PAGE;
        let query = admin
          .from("question_bank")
          .select("lesson_key, topic")
          .eq("subject", opts.subject)
          .or(
            opts.generatorMode
              ? "answer_status.in.(official,derived,published_third_party)"
              : `answer_status.in.(official,derived,published_third_party),and(answer_status.eq.held,source.eq.teacher_entry,updated_by.eq.teacher:${opts.teacherUserId ?? ""})`
          )
          .or("model_answer.not.is.null,parts.not.is.null")
          .or("needs_figure.is.null,needs_figure.eq.false,figures.not.is.null")
          .eq("figure_quarantined", false)
          .not("key_multi", "is", true)
          .or("row_state.is.null,row_state.neq.rejected")
          .or("preferred.is.null,preferred.eq.true")
          .or(
            hidden.length > 0
              ? `source_book.is.null,source_book.not.in.${inList(hidden)}`
              : "source_book.not.is.null,source_book.is.null"
          )
          .or(
            opts.generatorMode
              ? `language.eq.${language}`
              : `language.is.null,language.eq.${language}`
          )
          .order("id", { ascending: true })
          .range(from, from + PARTIAL_PAGE - 1);
        for (const filter of gradeScopeOrFilters(opts.scope)) query = query.or(filter);
        if (gate) query = query.or(regularStudentSourceFilter(gate));
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []) as PartialGroupRow[];
      })
    );
    let fetched = 0;
    for (const page of pages) {
      allRows.push(...page);
      fetched += page.length;
    }
    if (fetched < PARTIAL_PAGE * PARTIAL_PAGE_CONCURRENCY) break;
  }
  return groupTeacherBankPartials(allRows);
}

export interface ResolvedPartialSelection {
  /** مفاتيح الدروس الخام ورا الجزئيات المختارة/المطابقة — خادم بس. */
  lessonKeys: string[];
  /** موضوعات خام ورا الجزئيات لما التصنيف في topic — خادم بس. */
  topics: string[];
  /** أسماء الجزئيات النظيفة اللي هتتدمج في الورقة. */
  labels: string[];
  /** النطاق الفعلي بعد ما النص الحر قال صف/نظام/شعبة صراحة. */
  scope: TeacherBankScope;
  /** جملة الفهم اللي بتتعرض للمدرس. */
  understanding: string;
}

export type PartialSelectionResult =
  | { ok: true; selection: ResolvedPartialSelection }
  | { ok: false; response: Response };

/**
 * حل اختيار الجزئيات (اختيار متعدد من القايمة + نص حر) لمفاتيح
 * دروس جوه مادة المدرس ونطاقه بس:
 * - معرّف جزئية مش موجود في مادته/نطاقه = 403 (جزئية مادة تانية
 *   أو صف تاني ما بتتفتحش بتخمين المعرّف).
 * - نص حر بيطلب مادة تانية = 403، ونص ما اتطابقش مع أي جزئية من
 *   مادته = 422 بجملة الفهم، ومش بنبني ورقة منهج كامل بالغلط.
 * - صف/نظام/شعبة مذكورين صراحة في النص بيبقوا النطاق الفعلي
 *   وبيتقالوا في جملة الفهم.
 */
export async function resolvePartialSelection(
  admin: Admin,
  opts: PartialFetchOptions & {
    partialIds?: string[] | null;
    freeText?: string | null;
  }
): Promise<PartialSelectionResult> {
  const partialIds = [...new Set((opts.partialIds ?? []).map((id) => id.trim()).filter(Boolean))];
  const freeText = String(opts.freeText ?? "").trim().slice(0, 500);
  if (partialIds.length === 0 && !freeText) {
    return {
      ok: true,
      selection: {
        lessonKeys: [],
        topics: [],
        labels: [],
        scope: opts.scope,
        understanding: understandingLine({ subject: opts.subject, scope: opts.scope, partialLabels: [] }),
      },
    };
  }

  // النص الحر ممكن يحرّك النطاق (صف/نظام/شعبة صراحة)، فالجزئيات
  // بتتقرا في النطاق الفعلي بعد الحركة، مش قبلها. المطابقة نفسها
  // محتاجة القايمة، فبنقرا القايمة مرتين بس لما النطاق اتحرّك فعلًا:
  // مرة نعرف منها الفهم، ومرة في النطاق الجديد نطابق عليها بجد.
  let scope = opts.scope;
  let partials = await fetchTeacherBankPartials(admin, { ...opts, scope });
  let matchedIds: string[] = [];
  if (freeText) {
    const firstPass = matchFreeTextToPartials(freeText, partials, opts.subject);
    if (firstPass.foreignSubject) {
      return {
        ok: false,
        response: Response.json({ error: subjectLockMessage(opts.subject) }, { status: 403 }),
      };
    }
    const patched: TeacherBankScope = { ...scope, ...firstPass.scopePatch };
    if (
      patched.grade !== scope.grade ||
      patched.system !== scope.system ||
      patched.track !== scope.track
    ) {
      scope = patched;
      partials = await fetchTeacherBankPartials(admin, { ...opts, scope });
    }
    const understanding = matchFreeTextToPartials(freeText, partials, opts.subject);
    matchedIds = understanding.matched.map((item) => item.id);
    if (matchedIds.length === 0) {
      return {
        ok: false,
        response: Response.json(
          {
            error:
              "ما قدرناش نطابق كلامك مع جزئية من منهج مادتك في النطاق ده. اكتب اسم الدرس أو الفصل زي ما هو في المنهج، أو اختار من قائمة الجزئيات.",
            understanding: understandingLine({ subject: opts.subject, scope, partialLabels: [] }),
          },
          { status: 422 }
        ),
      };
    }
  }

  const byId = new Map(partials.map((partial) => [partial.id, partial]));
  const chosen: TeacherBankPartial[] = [];
  for (const id of [...partialIds, ...matchedIds]) {
    const partial = byId.get(id);
    if (!partial) {
      return {
        ok: false,
        response: Response.json(
          { error: "الجزئية دي مش من منهج مادتك في الصف والنظام والشعبة دول." },
          { status: 403 }
        ),
      };
    }
    if (!chosen.includes(partial)) chosen.push(partial);
  }

  const lessonKeys = [...new Set(chosen.flatMap((partial) => partial.lessonKeys))];
  const topics = [...new Set(chosen.flatMap((partial) => partial.topics))];
  if (chosen.length > 0 && lessonKeys.length === 0 && topics.length === 0) {
    // جزئية بلا مفاتيح دروس وراها ما تتحولش لورقة منهج كامل بالغلط.
    return {
      ok: false,
      response: Response.json(
        { error: "الجزئية دي مفيش أسئلة مربوطة بيها في النطاق ده لسه." },
        { status: 422 }
      ),
    };
  }
  const labels = chosen.map((partial) => partial.label);
  return {
    ok: true,
    selection: {
      lessonKeys,
      topics,
      labels,
      scope,
      understanding: understandingLine({ subject: opts.subject, scope, partialLabels: labels }),
    },
  };
}

/** مادة المدرس المقفولة لصفحات اللوحة (ورقة/مولّد/إدخال). */
export async function lockedSubjectForTeacherPage(
  teacherId: string
): Promise<string | null> {
  return resolveLockedTeacherSubject(createAdminClient(), teacherId);
}
