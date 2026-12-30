export type TeacherNotificationKind =
  | "announcement"
  | "homework"
  | "quiz"
  | "exam"
  | "video"
  | "result"
  | "lesson"
  | "group";

const KIND_META: Record<TeacherNotificationKind, { icon: string; label: string }> = {
  announcement: { icon: "📣", label: "إعلان" },
  homework: { icon: "📝", label: "واجب جديد" },
  quiz: { icon: "⚡", label: "كويز جديد" },
  exam: { icon: "🏆", label: "امتحان جديد" },
  video: { icon: "▶️", label: "محاضرة فيديو جديدة" },
  result: { icon: "✅", label: "نتيجة معتمدة" },
  lesson: { icon: "⏰", label: "تنبيه حصة" },
  group: { icon: "🎉", label: "انضمام للمجموعة" },
};

function clean(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

/**
 * عنوان الإشعار الخارجي: الطالب يعرف المرسل من شاشة القفل قبل ما يفتح.
 * مثال: 📣 أحمد أبو صيام — الرياضيات | السبت والثلاثاء: إعلان — مراجعة نهائية
 */
export function teacherNotificationTitle(input: {
  teacherName?: string | null;
  subject?: string | null;
  groupName?: string | null;
  kind: TeacherNotificationKind;
  headline?: string | null;
}): string {
  const meta = KIND_META[input.kind];
  const teacher = clean(input.teacherName) || "مدرسك";
  const subject = clean(input.subject);
  const group = clean(input.groupName);
  const headline = clean(input.headline);
  const identity = [teacher, subject].filter(Boolean).join(" — ");
  const audience = group ? ` | ${group}` : "";
  const detail = headline && headline !== meta.label ? `: ${meta.label} — ${headline}` : `: ${meta.label}`;
  return `${meta.icon} ${identity}${audience}${detail}`.slice(0, 180);
}

export function platformNotificationTitle(headline: string): string {
  const cleanHeadline = clean(headline);
  return cleanHeadline.startsWith("📣 إدارة نظملي")
    ? cleanHeadline.slice(0, 180)
    : `📣 إدارة نظملي: ${cleanHeadline}`.slice(0, 180);
}

/** نص واتساب/تيليجرام المنسوخ: نفس هوية الإشعار، لا عنوان عام مجهول. */
export function teacherAnnouncementMessage(input: {
  teacherName?: string | null;
  subject?: string | null;
  groupName?: string | null;
  title: string;
  body: string;
}): string {
  const title = clean(input.title);
  const teacher = clean(input.teacherName);
  const heading = teacher && title.includes(teacher)
    ? title
    : teacherNotificationTitle({
        teacherName: input.teacherName,
        subject: input.subject,
        groupName: input.groupName,
        kind: "announcement",
        headline: title,
      });
  return `${heading}\n\n${input.body.trim()}\n\n— نظملي`;
}
