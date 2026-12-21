import type { ParticipantStatus } from "./types";

/**
 * قواعد حالة المشارك: التحقق، والموافقة، وقفل الرفع.
 *
 * الفكرة في سطر واحد: **التحقق بيثبت ملكية وسيلة التواصل، والموافقة اليدوية
 * هي الباب الوحيد لحالة `active`.** يعني طالب أكّد بريده لسه `registered`
 * ومستني حد من فريق المسابقة يراجعه. الدوال هنا نقيّة (بلا قاعدة بيانات
 * وبلا شبكة) عشان تتختبر في `selftest.ts` وتتستخدم من الشاشة والسيرفر
 * بنفس المنطق.
 */

export type VerificationChannel = "email" | "whatsapp";

export interface VerificationState {
  email_verified_at: string | null;
  whatsapp_verified_at: string | null;
}

export interface ParticipantState extends VerificationState {
  participant_status: ParticipantStatus;
}

/** القنوات اللي اتأكدت فعلًا، بالترتيب اللي بنعرضه. */
export function verifiedChannels(state: VerificationState): VerificationChannel[] {
  const channels: VerificationChannel[] = [];
  if (state.email_verified_at) channels.push("email");
  if (state.whatsapp_verified_at) channels.push("whatsapp");
  return channels;
}

/** أي قناة متأكدة تكفي: التحقق ملكية، مش شرط هوية مزدوج. */
export function isVerified(state: VerificationState): boolean {
  return Boolean(state.email_verified_at || state.whatsapp_verified_at);
}

export function isActive(state: Pick<ParticipantState, "participant_status">): boolean {
  return state.participant_status === "active";
}

export type GateReason = "unverified" | "awaiting_approval" | "rejected" | "withdrawn";

export type Gate = { ok: true } | { ok: false; reason: GateReason };

/**
 * البوابة اللي بتقرر: يرفع ولا لأ.
 *
 * مش `active` يعني مقفول، ومفيش استثناء. الرسالة بتتحدد بالسبب الحقيقي
 * عشان الطالب يعرف يعمل إيه، بدل «مش مسموح».
 */
export function uploadGate(state: ParticipantState): Gate {
  if (state.participant_status === "disqualified") return { ok: false, reason: "rejected" };
  if (state.participant_status === "withdrawn") return { ok: false, reason: "withdrawn" };
  if (state.participant_status === "active") return { ok: true };
  // الحالة الوحيدة الباقية: registered
  if (!isVerified(state)) return { ok: false, reason: "unverified" };
  return { ok: false, reason: "awaiting_approval" };
}

export type Decision = "approve" | "reject";

export type ApprovalCheck =
  | { ok: true; status: ParticipantStatus }
  | { ok: false; reason: "already_active" | "already_rejected" | "unverified" };

/**
 * هل القرار ده ينفع دلوقتي؟
 *
 * * الموافقة محتاجة تحقق سابق: مانفعّلش حد ما أثبتش وسيلة تواصل.
 * * القرار على حالة اتقررت خلاص بيرجع بسبب صريح، مش تكرار صامت.
 * * الرفض ما بيحتاجش تحقق: رفض طلب ناقص مشروع.
 */
export function checkDecision(
  decision: Decision,
  state: ParticipantState
): ApprovalCheck {
  if (state.participant_status === "active") return { ok: false, reason: "already_active" };
  if (state.participant_status === "disqualified") return { ok: false, reason: "already_rejected" };
  if (decision === "approve" && !isVerified(state)) return { ok: false, reason: "unverified" };
  return { ok: true, status: decision === "approve" ? "active" : "disqualified" };
}

/** الحقول اللي بتتكتب مع القرار. كلها محمية بالحارس في القاعدة. */
export function decisionPatch(
  decision: Decision,
  staffUserId: string,
  note: string | null,
  now: string
): {
  participant_status: ParticipantStatus;
  approved_at: string | null;
  approved_by: string;
  decision_note: string | null;
  status_changed_at: string;
} {
  return {
    participant_status: decision === "approve" ? "active" : "disqualified",
    approved_at: decision === "approve" ? now : null,
    approved_by: staffUserId,
    decision_note: note,
    status_changed_at: now,
  };
}

/** الرسائل بنص واحد، عشان الشاشة والسيرفر ما يختلفوش. */
export const GATE_MESSAGES: Record<GateReason, { title: string; body: string }> = {
  unverified: {
    title: "أكّد بريدك أو رقم واتسابك الأول.",
    body: "التحقق بيثبت إن الوسيلة بتاعتك فعلًا. تقدر تكمله من صفحة بياناتك، وبعدها حسابك بيروح للمراجعة.",
  },
  awaiting_approval: {
    title: "حسابك اتأكد ومستني موافقة فريق المسابقة.",
    body: "بنراجع كل مشارك قبل ما يرفع، عشان المسابقة تفضل نضيفة. مش محتاج تعمل حاجة — هتلاقي الحالة اتغيرت هنا.",
  },
  rejected: {
    title: "مشاركتك في المسابقة متوقفة.",
    body: "لو مش فاهم السبب، كلّم فريق المسابقة من صفحة القواعد.",
  },
  withdrawn: {
    title: "مشاركتك مسحوبة.",
    body: "لو ده مش مقصود، كلّم فريق المسابقة.",
  },
};

/** بريد مقنّع للعرض: أول حرفين وبعدها النطاق. مفيش بريد كامل في واجهة. */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0) return null;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}${"•".repeat(Math.max(2, Math.min(6, local.length - head.length)))}@${domain}`;
}
