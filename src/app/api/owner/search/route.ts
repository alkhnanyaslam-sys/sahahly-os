import { ApiAuthError, adminHasScope, requireApiAdminScope, type AdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ownerJson, ownerTimeout } from "@/lib/owner-center";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * بحث شامل لمركز تحكم المالك (Ctrl+K): نتائج مجمعة من المستخدمين
 * والأسئلة والكتب والمواد والاختبارات، كل نتيجة برابط لصفحتها.
 * حدود صغيرة لكل مجموعة ومهلة إلغاء — البحث ما يخنقش القاعدة.
 */

type SearchItem = { id: string; title: string; subtitle?: string; href: string };
type SearchGroup = { key: string; label: string; items: SearchItem[] };

const PER_GROUP = 6;

/** هروب محارف ilike عشان بحث المستخدم ما يبقاش نمط. */
function likePattern(q: string): string {
  return `%${q.replace(/[%_\\]/g, (char) => `\\${char}`)}%`;
}

// eslint-disable-next-line
type AnyTable = any;

async function safe<T>(query: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  try {
    const { data, error } = await query;
    if (error || !data) return [];
    return data;
  } catch {
    return [];
  }
}

function dedupe(items: SearchItem[]): SearchItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).slice(0, PER_GROUP);
}

export async function GET(request: Request) {
  let actor;
  try {
    actor = await requireApiAdminScope("search.use");
  } catch (error) {
    if (error instanceof ApiAuthError) return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
    return ownerJson({ error: "غير مصرح بتنفيذ هذا الإجراء." }, 403);
  }

  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return ownerJson({ groups: [] });
  const pattern = likePattern(q);
  const encoded = encodeURIComponent(q);
  const admin = createAdminClient();
  // eslint-disable-next-line
  const from = (name: string): AnyTable => (admin as any).from(name);
  const signal = () => ownerTimeout(5000);

  const [
    teachersByName, teachersByPhone,
    studentsByName, studentsByPhone,
    profilesByName, profilesByPhone,
    questions, sourceBooks, libraryBooks, subjects, quizzesBySubject, quizzesByTopic,
  ] = await Promise.all([
    safe<{ id: string; name: string; subject: string | null; phone: string | null }>(
      from("teachers").select("id, name, subject, phone").ilike("name", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ id: string; name: string; subject: string | null; phone: string | null }>(
      from("teachers").select("id, name, subject, phone").ilike("phone", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ id: string; name: string; student_phone: string | null; parent_phone: string | null }>(
      from("students").select("id, name, student_phone, parent_phone").ilike("name", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ id: string; name: string; student_phone: string | null; parent_phone: string | null }>(
      from("students").select("id, name, student_phone, parent_phone").ilike("parent_phone", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ user_id: string; full_name: string; whatsapp: string | null; country: string | null }>(
      from("student_profiles").select("user_id, full_name, whatsapp, country").ilike("full_name", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ user_id: string; full_name: string; whatsapp: string | null; country: string | null }>(
      from("student_profiles").select("user_id, full_name, whatsapp, country").ilike("whatsapp", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    // الـview الخفيفة أولًا (من غير نصوص ثقيلة)؛ لو مش مطبّقة نرجع للجدول بحد صغير.
    (async () => {
      // الرجوع للجدول الثقيل عند غياب الـview بس، مش عند صفر نتائج.
      try {
        const { data, error } = await from("question_bank_light")
          .select("id, subject, topic, question")
          .ilike("question", pattern)
          .limit(PER_GROUP)
          .abortSignal(signal());
        if (!error) return (data ?? []) as { id: string; subject: string | null; topic: string | null; question: string | null }[];
      } catch {
        // كمّل للجدول الأساسي.
      }
      return safe<{ id: string; subject: string | null; topic: string | null; question: string | null }>(
        from("question_bank").select("id, subject, topic, question").ilike("question", pattern).limit(PER_GROUP).abortSignal(signal())
      );
    })(),
    safe<{ id: string; name: string; kind: string | null }>(
      from("source_books").select("id, name, kind").ilike("name", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ id: string; title: string; subject: string | null; grade_label: string | null }>(
      from("library_books").select("id, title, subject, grade_label").ilike("title", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ id: string; name: string; language: string | null }>(
      from("subjects").select("id, name, language").ilike("name", pattern).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ id: string; subject: string; topic: string | null; status: string }>(
      from("quiz_sessions").select("id, subject, topic, status").ilike("subject", pattern).order("created_at", { ascending: false }).limit(PER_GROUP).abortSignal(signal())
    ),
    safe<{ id: string; subject: string; topic: string | null; status: string }>(
      from("quiz_sessions").select("id, subject, topic, status").ilike("topic", pattern).order("created_at", { ascending: false }).limit(PER_GROUP).abortSignal(signal())
    ),
  ]);

  const groups: SearchGroup[] = [
    {
      key: "teachers",
      label: "المدرسون",
      items: dedupe(
        [...teachersByName, ...teachersByPhone].map((row) => ({
          id: row.id,
          title: row.name,
          subtitle: [row.subject, row.phone].filter(Boolean).join(" · ") || undefined,
          href: `/owner/teachers?q=${encodeURIComponent(row.name)}`,
        }))
      ),
    },
    {
      key: "students",
      label: "الطلاب",
      items: dedupe([
        ...[...studentsByName, ...studentsByPhone].map((row) => ({
          id: `center-${row.id}`,
          title: row.name,
          subtitle: `طالب سنتر${row.student_phone || row.parent_phone ? ` · ${row.student_phone ?? row.parent_phone}` : ""}`,
          href: `/owner/students?q=${encodeURIComponent(row.name)}`,
        })),
        ...[...profilesByName, ...profilesByPhone].map((row) => ({
          id: `platform-${row.user_id}`,
          title: row.full_name,
          subtitle: `طالب منصة${row.whatsapp ? ` · ${row.whatsapp}` : ""}${row.country ? ` · ${row.country}` : ""}`,
          href: `/owner/students?q=${encodeURIComponent(row.full_name)}`,
        })),
      ]),
    },
    {
      key: "questions",
      label: "بنك الأسئلة",
      items: dedupe(
        questions.map((row) => ({
          id: String(row.id),
          title: (row.question ?? "سؤال بدون نص").slice(0, 120),
          subtitle: [row.subject, row.topic].filter(Boolean).join(" · ") || undefined,
          href: `/owner/questions?q=${encoded}`,
        }))
      ),
    },
    {
      key: "books",
      label: "الكتب والمصادر",
      items: dedupe([
        ...sourceBooks.map((row) => ({
          id: `source-${row.id}`,
          title: row.name,
          subtitle: row.kind ? `مصدر مسجل · ${row.kind}` : "مصدر مسجل",
          href: `/owner/books?q=${encodeURIComponent(row.name)}`,
        })),
        ...libraryBooks.map((row) => ({
          id: `library-${row.id}`,
          title: row.title,
          subtitle: ["مكتبة الوزارة", row.subject, row.grade_label].filter(Boolean).join(" · "),
          href: `/owner/books?q=${encodeURIComponent(row.title)}`,
        })),
      ]),
    },
    {
      key: "subjects",
      label: "المواد",
      items: dedupe(
        subjects.map((row) => ({
          id: row.id,
          title: row.name,
          subtitle: row.language ? `لغة الدراسة: ${row.language}` : undefined,
          href: `/owner/subjects?q=${encodeURIComponent(row.name)}`,
        }))
      ),
    },
    {
      key: "quizzes",
      label: "الاختبارات",
      items: dedupe(
        [...quizzesBySubject, ...quizzesByTopic].map((row) => ({
          id: row.id,
          title: row.topic ? `${row.subject} — ${row.topic}` : row.subject,
          subtitle: row.status === "submitted" ? "مكتمل" : row.status,
          href: `/owner/quizzes?q=${encodeURIComponent(row.subject)}`,
        }))
      ),
    },
  ].filter((group) => group.items.length > 0);

  // كل مجموعة بحث مربوطة بنطاق صفحتها: الدعم ما يشوفش الأسئلة،
  // ومدير المحتوى ما يشوفش بيانات المدرسين والطلاب وأرقامهم.
  const GROUP_SCOPES: Record<string, AdminScope> = {
    teachers: "users.view",
    students: "users.view",
    questions: "content.view",
    books: "books.view",
    subjects: "subjects.manage",
    quizzes: "quizzes.view",
  };
  const visible = groups.filter(
    (group) => GROUP_SCOPES[group.key] && adminHasScope(actor, GROUP_SCOPES[group.key])
  );

  return ownerJson({ groups: visible });
}
