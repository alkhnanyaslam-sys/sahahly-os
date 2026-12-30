import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { adminHasScope, getPlatformAdmin } from "@/lib/auth";
import { guardOwnerApiActor } from "@/lib/owner-ops";
import { ownerJson, ownerTimeout } from "@/lib/owner-center";
import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import {
  buildAgentPrompt,
  detectIntent,
  extractQuoted,
  isConfirmation,
  numbersGrounded,
  practicalFallback,
  sanitizeHistory,
  type ChatAction,
  type ChatTurn,
} from "@/lib/chat-agent-core";
import { auditOwnerAction } from "@/lib/owner-center";
import { liveQuestionCount } from "@/lib/question-count";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * مساعد المالك داخل بوابة الإدارة: يجيب من إحصاءات المنصة الحقيقية
 * (حسابات/اشتراكات/بنك أسئلة) بعدّادات head:true وكاشات الملخص —
 * مفيش مسح question_bank ومفيش رقم مخترع. كل مجموعة حقائق مقيّدة
 * بنطاقها الإداري (users.view / payments.view / content.view)،
 * والمالك عنده كل النطاقات. Gemini اختياري للصياغة من الحقائق بس،
 * وأي رقم بره الحقائق يوقع الرد الحتمي مكانه.
 */

const bodySchema = z.object({
  message: z.string().trim().min(1, "اكتب سؤالك الأول.").max(500),
  history: z.unknown().optional(),
});

interface OwnerFacts {
  teachers: number | null;
  students: number | null;
  activeStudentSubs: number | null;
  activeTeacherSubs: number | null;
  bankTotal: number | null;
  bankTopSubjects: { subject: string; count: number }[] | null;
  printable: number | null;
  bankComputedAt: string | null;
}

// eslint-disable-next-line
type AnyTable = any;

async function collectFacts(scopes: {
  users: boolean;
  payments: boolean;
  content: boolean;
}): Promise<OwnerFacts> {
  const admin = createAdminClient();
  const table = (name: string): AnyTable => admin.from(name as never) as AnyTable;
  const count = async (name: string, column = "id"): Promise<number | null> => {
    try {
      const { count: value, error } = await table(name)
        .select(column, { count: "exact", head: true })
        .abortSignal(ownerTimeout());
      return error || typeof value !== "number" ? null : value;
    } catch {
      return null;
    }
  };

  const [teachers, students, subsResult, bankResult, printableResult, liveCount] = await Promise.all([
    scopes.users ? count("teachers") : Promise.resolve(null),
    scopes.users ? count("student_profiles", "user_id") : Promise.resolve(null),
    scopes.payments
      ? table("billing_subscriptions")
          .select("audience, status")
          .eq("status", "active")
          .limit(5000)
          .abortSignal(ownerTimeout())
          .then((r: AnyTable) => r)
          .catch(() => ({ data: null }))
      : Promise.resolve({ data: null }),
    scopes.content
      ? table("bank_subjects_cache")
          .select("subject, count, computed_at")
          .order("count", { ascending: false })
          .abortSignal(ownerTimeout())
          .then((r: AnyTable) => r)
          .catch(() => ({ data: null }))
      : Promise.resolve({ data: null }),
    scopes.content
      ? table("printable_counts_cache")
          .select("printable, computed_at")
          .eq("gate_open", false)
          .abortSignal(ownerTimeout())
          .then((r: AnyTable) => r)
          .catch(() => ({ data: null }))
      : Promise.resolve({ data: null }),
    scopes.content ? liveQuestionCount() : Promise.resolve(null),
  ]);

  const subs = (subsResult.data ?? null) as { audience: string }[] | null;
  const bankRows = (bankResult.data ?? null) as
    | { subject: string; count: number; computed_at: string }[]
    | null;
  const printableRows = (printableResult.data ?? null) as
    | { printable: number; computed_at: string }[]
    | null;

  return {
    teachers,
    students,
    activeStudentSubs: subs ? subs.filter((s) => s.audience === "student").length : null,
    activeTeacherSubs: subs ? subs.filter((s) => s.audience === "teacher").length : null,
    // الإجمالي من العدّ الحي الواحد (نفس رقم اللاندنج)، مش مجموع
    // كاش المواد القديم؛ الكاش لسه لأكبر المواد بس.
    bankTotal:
      liveCount?.total ??
      (bankRows ? bankRows.reduce((sum, r) => sum + (Number(r.count) || 0), 0) : null),
    bankTopSubjects: bankRows
      ? bankRows.slice(0, 5).map((r) => ({ subject: r.subject, count: Number(r.count) || 0 }))
      : null,
    printable: printableRows
      ? printableRows.reduce((sum, r) => sum + (Number(r.printable) || 0), 0)
      : null,
    bankComputedAt: liveCount?.measuredAt ?? printableRows?.[0]?.computed_at ?? null,
  };
}

function factsText(facts: OwnerFacts): string {
  const lines: string[] = [];
  if (facts.teachers !== null) lines.push(`حسابات المدرسين: ${facts.teachers}`);
  if (facts.students !== null) lines.push(`حسابات الطلاب: ${facts.students}`);
  if (facts.activeStudentSubs !== null) {
    lines.push(`اشتراكات نشطة: طلاب ${facts.activeStudentSubs}، مدرسين ${facts.activeTeacherSubs ?? 0}`);
  }
  if (facts.bankTotal !== null) {
    lines.push(
      `بنك الأسئلة (عدّ حي${facts.bankComputedAt ? `، آخر قياس ${String(facts.bankComputedAt).slice(0, 10)}` : ""}): الإجمالي ${facts.bankTotal}` +
        (facts.printable !== null ? `، والقابل للخدمة للطالب العادي ببوابة المصدر الحالية: ${facts.printable}` : "")
    );
  }
  if (facts.bankTopSubjects?.length) {
    lines.push(
      `أكبر مواد البنك: ${facts.bankTopSubjects.map((s) => `${s.subject} ${s.count}`).join("، ")}`
    );
  }
  return lines.join("\n");
}

function deterministicReply(message: string, facts: OwnerFacts): string {
  const text = message.replace(/[؟?!.،]/g, " ");
  const has = (...words: string[]) => words.some((w) => text.includes(w));
  const unavailable = "البيانات دي مش متاحة لنطاق دورك الإداري.";

  if (has("بنك", "أسئلة", "اسئلة", "مواد")) {
    if (facts.bankTotal === null) return unavailable;
    return `بنك الأسئلة إجماليه ${facts.bankTotal} سؤال (عدّ حي${facts.bankComputedAt ? `، آخر قياس ${String(facts.bankComputedAt).slice(0, 10)}` : ""})${facts.printable !== null ? `، والقابل للخدمة للطالب العادي ببوابة المصدر الحالية ${facts.printable}` : ""}.${facts.bankTopSubjects?.length ? ` أكبر المواد: ${facts.bankTopSubjects.map((s) => `${s.subject} ${s.count}`).join("، ")}.` : ""} التفاصيل في قسم «بنك الأسئلة».`;
  }
  if (has("اشتراك", "مدفوع", "إيراد", "ايراد")) {
    if (facts.activeStudentSubs === null) return unavailable;
    return `الاشتراكات النشطة دلوقتي: طلاب ${facts.activeStudentSubs} ومدرسين ${facts.activeTeacherSubs ?? 0}. التفاصيل والفواتير في قسم «الاشتراكات والمدفوعات».`;
  }
  if (has("حساب", "مدرس", "طالب", "مستخدم")) {
    if (facts.teachers === null && facts.students === null) return unavailable;
    return `حسابات المنصة: مدرسين ${facts.teachers ?? "غير متاح"} وطلاب ${facts.students ?? "غير متاح"}. إدارة الحسابات في قسم «الحسابات».`;
  }
  const summary = factsText(facts);
  return summary
    ? `دي آخر أرقام المنصة الحقيقية:\n${summary}\nاسألني عن الحسابات أو الاشتراكات أو بنك الأسئلة بالتفصيل.`
    : "مش قادر أوصل لإحصاءات المنصة دلوقتي. جرّب تاني بعد شوية.";
}

async function modelReply(
  message: string,
  facts: OwnerFacts,
  history: ChatTurn[]
): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const { coachReply } = await import("@/lib/gemini");
    const prompt = buildAgentPrompt({
      roleLabel: "مساعد مالك منصة نظملي",
      facts: factsText(facts),
      history,
      message,
      capabilities:
        "تحليل أرقام المنصة، تجهيز إعلان موجه للطلاب أو المدرسين أو الكل ونشره بعد تأكيد صريح مع سجل تدقيق، وتقارير حسابات واشتراكات وبنك أسئلة",
    });
    const text = await Promise.race([
      coachReply({ prompt, feature: "owner-chat" }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 12000)),
    ]);
    const cleaned = text.trim();
    if (cleaned.length < 2 || cleaned.length > 2000) return null;
    const normalizeDigits = (value: string) =>
      value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    if (!numbersGrounded(cleaned, factsText(facts))) return null;
    return cleaned;
  } catch {
    return null;
  }
}


interface ActionResult { reply: string; actions: ChatAction[] }

/**
 * إعلان موجه من الشات: اقتراح أولًا ثم نشر بعد تأكيد صريح، بنطاق
 * notifications.manage وسجل تدقيق. مفيش نشر من رسالة واحدة غامضة.
 */
async function executeBroadcast(
  adminUser: Awaited<ReturnType<typeof getPlatformAdmin>>,
  message: string,
  history: ChatTurn[]
): Promise<ActionResult | null> {
  if (!adminUser) return null;
  const lastAssistant = [...history].reverse().find((t) => t.role === "assistant")?.text ?? "";

  if (isConfirmation(message) && lastAssistant.includes("أكد النشر")) {
    if (!adminHasScope(adminUser, "notifications.manage")) {
      return { reply: practicalFallback({ reason: "نشر الإعلانات مش داخل نطاق دورك الإداري.", alternative: "جهز نص الإعلان وابعته لصاحب نطاق الإشعارات، أو افتح قسم الإعلانات لو متاح لك." }), actions: [{ label: "قسم الإعلانات", href: "/owner/notifications", kind: "open" }] };
    }
    const title = extractQuoted(lastAssistant);
    const bodyMatch = lastAssistant.match(/نصه:\s*([^\n]+)/);
    const audience = lastAssistant.includes("للطلاب") ? "students" : lastAssistant.includes("للمدرسين") ? "teachers" : "all";
    if (!title || !bodyMatch?.[1]) return null;
    const admin = createAdminClient();
    // eslint-disable-next-line
    const { data, error } = await (admin as any)
      .from("broadcasts")
      .insert({
        title,
        body: bodyMatch[1].trim(),
        audience_scope: audience,
        delivery_channel: "dashboard",
        status: "published",
        starts_at: new Date().toISOString(),
        created_by: adminUser.userId,
        updated_by: adminUser.userId,
      })
      .select("id, title, status, audience_scope")
      .single();
    if (error || !data) {
      return { reply: practicalFallback({ reason: "مقدرتش أنشر الإعلان دلوقتي بسبب عطل مؤقت أو استهداف غير متاح.", alternative: "انشره من قسم الإعلانات بنفس النص، أو جرّب تاني بعد شوية." }), actions: [{ label: "قسم الإعلانات", href: "/owner/notifications", kind: "open" }] };
    }
    await auditOwnerAction({
      action: "owner.broadcast.publish",
      entityType: "broadcast",
      entityId: data.id,
      actorId: adminUser.userId,
      details: { title, audience_scope: audience, via: "owner-chat" },
    });
    return {
      reply: `اتنشر الإعلان «${title}» ${audience === "students" ? "للطلاب" : audience === "teachers" ? "للمدرسين" : "للكل"} داخل المنصة، واتسجل في سجل التدقيق.`,
      actions: [{ label: "قسم الإعلانات", href: "/owner/notifications", kind: "done" }],
    };
  }

  if (detectIntent(message) !== "broadcast") return null;
  const title = extractQuoted(message);
  const body = message.match(/(?:نصه|يقول|مكتوب فيه)[:：]?\s*([^\n]{2,500})/)?.[1]?.trim() ?? title;
  if (!title || !body) {
    return {
      reply: practicalFallback({
        reason: "تمام، أجهز لك إعلان موجه وأنشره بعد تأكيدك.",
        alternative: "اكتب العنوان بين علامتين والجمهور والنص، زي: انشر إعلان «صيانة قصيرة» للطلاب نصه: المنصة هتتوقف ساعة الفجر.",
        question: "عنوان الإعلان إيه، وللطلاب ولا المدرسين ولا الكل؟",
      }),
      actions: [],
    };
  }
  const audienceLabel = /مدرس/.test(message) ? "للمدرسين" : /طالب|طلاب/.test(message) ? "للطلاب" : "للكل";
  return {
    reply: `هعمل إعلان «${title}» ${audienceLabel} داخل المنصة.\nنصه: ${body}\nأكد النشر؟ اكتب «أيوه» وهنشره وأسجله في التدقيق.`,
    actions: [],
  };
}

export async function POST(request: Request) {
  const { denied } = await guardOwnerApiActor(request, "dashboard.view");
  if (denied) return denied;
  const admin = await getPlatformAdmin();
  if (!admin) return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
  if (!(await allowRequest("owner-chat", admin.userId, 3600, 60))) return ownerJson({ error: "رسائل كتير في وقت قصير. استنى شوية." }, 429);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ownerJson({ error: "البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني." }, 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return ownerJson({ error: firstZodError(parsed.error) }, 400);
  }

  try {
    const history = sanitizeHistory(parsed.data.history);
    const action = await executeBroadcast(admin, parsed.data.message, history);
    if (action) return ownerJson(action);
    const facts = await collectFacts({
      users: adminHasScope(admin, "users.view"),
      payments: adminHasScope(admin, "payments.view"),
      content: adminHasScope(admin, "content.view"),
    });
    const reply =
      (await modelReply(parsed.data.message, facts, history)) ??
      deterministicReply(parsed.data.message, facts);
    return ownerJson({ reply, actions: [] });
  } catch {
    return ownerJson(
      { error: "المساعد مش قادر يوصل لإحصاءات المنصة دلوقتي. جرّب تاني بعد شوية." },
      503
    );
  }
}
