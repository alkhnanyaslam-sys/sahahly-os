import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { contestDb } from "./db";
import type { ContestRow, ContestStaffRow, ParticipantRow } from "./types";

/**
 * هوية المشارك في المسابقة.
 *
 * مفيش حساب تاني: الجلسة هي جلسة المنصة نفسها (كوكيز @supabase/ssr على نفس
 * المضيف)، وصف المشاركة مربوط بـ auth.users(id). اللي مش مسجّل دخول ما بيشوفش
 * حاجة، واللي بريده مش متأكد ما بيدخلش، زي بوابة الطالب بالحرف.
 */

export interface ContestContext {
  userId: string;
  email: string | null;
  contest: ContestRow | null;
  participant: ParticipantRow | null;
}

async function activeContest(): Promise<ContestRow | null> {
  const db = contestDb();
  const { data } = await db
    .from<ContestRow>("contests")
    .select("*")
    .eq("status", "active")
    .order("starts_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export const getContestContext = cache(async (): Promise<ContestContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;
  // نفس قاعدة المنصة: الحساب ما بيفتحش قبل تأكيد البريد.
  if (!user.email_confirmed_at) return null;

  const contest = await activeContest();
  if (!contest) {
    return { userId: user.id, email: user.email ?? null, contest: null, participant: null };
  }

  const db = contestDb();
  const { data: participant } = await db
    .from<ParticipantRow>("contest_participants")
    .select("*")
    .eq("contest_id", contest.id)
    .eq("user_id", user.id)
    .maybeSingle();

  return {
    userId: user.id,
    email: user.email ?? null,
    contest,
    participant: participant ?? null,
  };
});

/** للصفحات: تحويل واضح بدل شاشة فاضية. */
export async function requireContestContext(): Promise<ContestContext> {
  const context = await getContestContext();
  if (!context) redirect("/contest/login");
  return context;
}

/** مشارك مسجّل ومؤكَّد وله صف مشاركة. */
export async function requireParticipant(): Promise<
  ContestContext & { participant: ParticipantRow; contest: ContestRow }
> {
  const context = await requireContestContext();
  if (!context.contest) redirect("/contest?state=no-contest");
  if (!context.participant) redirect("/contest/register");
  if (context.participant.participant_status === "disqualified" || context.participant.participant_status === "withdrawn") redirect("/contest?state=blocked");
  return context as ContestContext & { participant: ParticipantRow; contest: ContestRow };
}

export class ContestAuthError extends Error {
  status = 401 as const;
  constructor(message = "لازم تسجّل دخول الأول.") {
    super(message);
    this.name = "ContestAuthError";
  }
}

/** لمسارات الـ API: رمي خطأ بدل التحويل. */
export async function requireApiParticipant(): Promise<
  ContestContext & { participant: ParticipantRow; contest: ContestRow }
> {
  const context = await getContestContext();
  if (!context) throw new ContestAuthError();
  if (!context.contest) throw new ContestAuthError("مفيش مسابقة مفتوحة دلوقتي.");
  if (!context.participant) throw new ContestAuthError("أكمل بياناتك الأول.");
  if (context.participant.participant_status === "disqualified" || context.participant.participant_status === "withdrawn") throw new ContestAuthError("مشاركتك موقوفة في المسابقة.");
  return context as ContestContext & { participant: ParticipantRow; contest: ContestRow };
}

export function contestAuthErrorResponse(error: unknown): Response | null {
  if (error instanceof ContestAuthError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return null;
}

/** صلاحيات المسابقة: أدوار منفصلة، ومالك المنصة فوقها كلها. */
export interface ContestStaff {
  userId: string;
  isPlatformAdmin: boolean;
  roles: ContestStaffRow["role"][];
}

export const getContestStaff = cache(async (): Promise<ContestStaff | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const db = contestDb();
  const [rolesResult, adminResult] = await Promise.all([
    db.from<ContestStaffRow>("contest_staff").select("role").eq("user_id", user.id),
    db.from<{ user_id: string }>("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);

  const roles = (rolesResult.data ?? []).map((row) => row.role);
  const isPlatformAdmin = Boolean(adminResult.data);

  if (!isPlatformAdmin && roles.length === 0) return null;
  return { userId: user.id, isPlatformAdmin, roles };
});

export function staffHas(staff: ContestStaff | null, role: ContestStaffRow["role"]): boolean {
  if (!staff) return false;
  return staff.isPlatformAdmin || staff.roles.includes(role);
}

export async function requireContestStaff(
  role: ContestStaffRow["role"] = "contest_admin"
): Promise<ContestStaff> {
  const staff = await getContestStaff();
  if (!staffHas(staff, role)) redirect("/contest");
  return staff as ContestStaff;
}
