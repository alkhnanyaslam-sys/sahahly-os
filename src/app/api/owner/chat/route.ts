import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { adminHasScope, getPlatformAdmin } from "@/lib/auth";
import { guardOwnerApiActor } from "@/lib/owner-ops";
import { ownerJson, ownerTimeout } from "@/lib/owner-center";
import { firstZodError } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";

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

  const [teachers, students, subsResult, bankResult, printableResult] = await Promise.all([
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
    bankTotal: bankRows ? bankRows.reduce((sum, r) => sum + (Number(r.count) || 0), 0) : null,
    bankTopSubjects: bankRows
      ? bankRows.slice(0, 5).map((r) => ({ subject: r.subject, count: Number(r.count) || 0 }))
      : null,
    printable: printableRows
      ? printableRows.reduce((sum, r) => sum + (Number(r.printable) || 0), 0)
      : null,
    bankComputedAt: bankRows?.[0]?.computed_at ?? printableRows?.[0]?.computed_at ?? null,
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
      `بنك الأسئلة (من كاش الملخص${facts.bankComputedAt ? `، آخر حساب ${String(facts.bankComputedAt).slice(0, 10)}` : ""}): الإجمالي ${facts.bankTotal}` +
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
    return `بنك الأسئلة إجماليه ${facts.bankTotal} سؤال (من كاش الملخص${facts.bankComputedAt ? ` بتاريخ ${String(facts.bankComputedAt).slice(0, 10)}` : ""})${facts.printable !== null ? `، والقابل للخدمة للطالب العادي ببوابة المصدر الحالية ${facts.printable}` : ""}.${facts.bankTopSubjects?.length ? ` أكبر المواد: ${facts.bankTopSubjects.map((s) => `${s.subject} ${s.count}`).join("، ")}.` : ""} التفاصيل في قسم «بنك الأسئلة».`;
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

async function modelReply(message: string, facts: OwnerFacts): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const { coachReply } = await import("@/lib/gemini");
    const prompt = [
      "إنت مساعد مالك منصة نظملي داخل بوابة الإدارة. جاوب بالعربية المصرية باختصار.",
      "استخدم الحقائق دي بس، وممنوع تخترع أي رقم أو اسم مش موجود فيها.",
      "لو السؤال بره الحقائق، قول إنك ما تعرفش ودلّه على القسم المناسب في البوابة.",
      "",
      "الحقائق:",
      factsText(facts),
      "",
      `سؤال المالك: ${message}`,
    ].join("\n");
    const text = await Promise.race([
      coachReply({ prompt, feature: "owner-chat" }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 12000)),
    ]);
    const cleaned = text.trim();
    if (cleaned.length < 2 || cleaned.length > 2000) return null;
    const normalizeDigits = (value: string) =>
      value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    const factNumbers = new Set(
      (normalizeDigits(factsText(facts)).match(/\d+(?:\.\d+)?/g) ?? []).map((n) =>
        String(Number(n))
      )
    );
    const replyNumbers = normalizeDigits(cleaned).match(/\d+(?:\.\d+)?/g) ?? [];
    if (replyNumbers.some((n) => !factNumbers.has(String(Number(n))))) return null;
    return cleaned;
  } catch {
    return null;
  }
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
    const facts = await collectFacts({
      users: adminHasScope(admin, "users.view"),
      payments: adminHasScope(admin, "payments.view"),
      content: adminHasScope(admin, "content.view"),
    });
    const reply =
      (await modelReply(parsed.data.message, facts)) ??
      deterministicReply(parsed.data.message, facts);
    return ownerJson({ reply });
  } catch {
    return ownerJson(
      { error: "المساعد مش قادر يوصل لإحصاءات المنصة دلوقتي. جرّب تاني بعد شوية." },
      503
    );
  }
}
