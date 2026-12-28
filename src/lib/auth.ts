import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { OWNER_EMAIL } from "@/lib/owner-email";
import { OWNER_SESSION_COOKIE, refreshOwnerSessionToken } from "@/lib/owner-session";
import {
  isAdminRole,
  roleHasScope,
  scopesForRole,
  type AdminRole,
  type AdminScope,
} from "@/lib/admin-roles";

export type { AdminRole, AdminScope } from "@/lib/admin-roles";
import type { AssistantRole } from "@/types/database";

/** "owner" = المدرس صاحب الحساب، وباقي الأدوار للمساعدين. */
export type AppRole = "owner" | AssistantRole;

export type Permission =
  | "dashboard.view"
  | "grading.review"
  | "grading.approve"
  | "assessments.manage"
  | "attendance.scan"
  | "students.manage"
  | "payments.manage"
  | "analytics.view"
  | "exam_generator.use"
  | "summaries.use"
  | "assistants.manage"
  | "billing.manage";

export interface AuthContext {
  userId: string;
  email: string | null;
  name: string;
  role: AppRole;
  /** معرّف المدرس الذي تتبعه البيانات (المدرس نفسه أو المدرس صاحب المساعد). */
  teacherId: string;
  /** انتهت فترة التجربة المجانية: الحساب سليم لكن الوصول للوحة متوقف. */
  trialEnded: boolean;
  /**
   * الحساب مقروء بس: التجربة خلصت أو الاشتراك انتهى، فبيشوف بياناته
   * لكن المولّدات والرفع والإنشاء اتقفلوا لحد ما يجدّد.
   */
  readOnly: boolean;
}

export interface PlatformAdminContext {
  userId: string;
  email: string;
  /** مالك أو دور إداري متدرج معيّن من المالك. */
  role: AdminRole;
  scopes: readonly AdminScope[];
}

const ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  owner: [
    "dashboard.view",
    "grading.review",
    "grading.approve",
    "assessments.manage",
    "attendance.scan",
    "students.manage",
    "payments.manage",
    "analytics.view",
    "exam_generator.use",
    "summaries.use",
    "assistants.manage",
    "billing.manage",
  ],
  admin: [
    "dashboard.view",
    "grading.review",
    "grading.approve",
    "assessments.manage",
    "attendance.scan",
    "students.manage",
    "payments.manage",
    "analytics.view",
    "exam_generator.use",
    "summaries.use",
  ],
  grader: [
    "dashboard.view",
    "grading.review",
    "grading.approve",
    "analytics.view",
  ],
  receptionist: [
    "dashboard.view",
    "attendance.scan",
    "students.manage",
    "payments.manage",
  ],
};

export function hasPermission(role: AppRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsFor(role: AppRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

/**
 * يحدد هوية المستخدم الحالي ودوره وأي مدرس تتبعه بياناته.
 * يتحقق من الجلسة عبر supabase.auth.getUser() (تحقق فعلي من الخادم)،
 * ثم يبحث عن سجل المدرس أو المساعد المطابق لهذا المستخدم.
 * يعيد null إذا لم يكن هناك مستخدم مسجّل أو لم يُربط حسابه بأي مدرس.
 *
 * البحث يتم بعميل الخدمة لكنه مقيّد حصريًا بمعرّف/بريد المستخدم الموثّق،
 * لذلك لا يتسرّب منه أي سجل يخص شخصًا آخر.
 */
function isMissingOptionalColumn(error: { code?: string; message?: string } | null) {
  return error?.code === "42703"
    || error?.code === "PGRST204"
    || Boolean(error?.message && /is_suspended|trial_ends_at/i.test(error.message) && /column|schema cache/i.test(error.message));
}

interface TeacherAccess {
  /** لا وصول مطلقًا: موقوف أو اشتراك منتهٍ. */
  blocked: boolean;
  /** الوصول متوقف لأن فترة التجربة انتهت (لا لأن الحساب موقوف). */
  trialEnded: boolean;
  /** الحساب مقروء بس: يشوف بياناته، والمولّدات والرفع والإنشاء مقفولين. */
  readOnly: boolean;
}

/**
 * حالة وصول المدرس، محسوبة على السيرفر من صف المدرس نفسه.
 * - blocked: موقوف أو subscription_status = expired.
 * - trialEnded: الحالة trial وتاريخ trial_ends_at مضى.
 * إذا كان عمود trial_ends_at غير موجود بعد (الترحيل لم يُطبَّق)، لا يُقفل أحد:
 * الفشل المفتوح هنا مقصود، لأن القفل الخاطئ يمنع مدرسًا مدفوعًا من العمل.
 */
async function getTeacherAccess(
  admin: ReturnType<typeof createAdminClient>,
  teacherId: string
): Promise<TeacherAccess> {
  const { data, error } = await admin
    .from("teachers")
    .select("is_suspended, subscription_status, trial_ends_at")
    .eq("id", teacherId)
    .abortSignal(AbortSignal.timeout(5000)).maybeSingle();

  if (error) {
    if (!isMissingOptionalColumn(error)) return { blocked: true, trialEnded: false, readOnly: false };

    const fallback = await admin
      .from("teachers")
      .select("subscription_status")
      .eq("id", teacherId)
      .abortSignal(AbortSignal.timeout(5000)).maybeSingle();

    if (fallback.error || !fallback.data) return { blocked: true, trialEnded: false, readOnly: false };
    return {
      blocked: false,
      trialEnded: false,
      readOnly: false,
    };
  }

  if (!data) return { blocked: true, trialEnded: false, readOnly: false };
  // المجانية دائمة بحدودها: انتهاء مدفوع أو مرور تاريخ التجربة القديم
  // لا يقفل الحساب ولا يخليه قراءة فقط؛ الموقوف من الإدارة بس بيتمنع.
  if (data.is_suspended) {
    return { blocked: true, trialEnded: false, readOnly: false };
  }

  // استحقاق مكتوب من لوحة المالك: هو اللي بيحدد مفعّل/منتهي/موقوف.
  const { data: entitlement } = await admin
    .from("account_entitlements")
    .select("status, ends_at")
    .eq("kind", "teacher")
    .eq("subject_id", teacherId)
    .abortSignal(AbortSignal.timeout(5000)).maybeSingle<{ status: string; ends_at: string | null }>();

  if (entitlement?.status === "stopped") {
    return { blocked: true, trialEnded: false, readOnly: false };
  }

  // استحقاق مدفوع انتهى = رجوع لحدود المجانية الدائمة، مش قفل.
  void entitlement;

  return { blocked: false, trialEnded: false, readOnly: false };
}

export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;
  // الحساب مش بيتفعّل قبل ما صاحبه يدخل كود تأكيد البريد.
  if (!user.email_confirmed_at) return null;

  const admin = createAdminClient();

  // إعادة محاولة واحدة عند خطأ القراءة: فشل مؤقت تحت التشبع كان
  // بيخلي المدرس المسجّل يتلف بين /login و/dashboard كأن دخوله مرفوض.
  let teacher = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await admin
      .from("teachers")
      .select("id, name")
      .eq("id", user.id)
      .abortSignal(AbortSignal.timeout(8000)).maybeSingle();
    if (!result.error) {
      teacher = result.data;
      break;
    }
  }

  if (teacher) {
    const access = await getTeacherAccess(admin, teacher.id);
    if (!access.blocked) {
      return {
        userId: user.id,
        email: user.email ?? null,
        name: teacher.name,
        role: "owner",
        teacherId: teacher.id,
        trialEnded: access.trialEnded,
        readOnly: access.readOnly,
      };
    }
  }

  const { data: assistantById } = await admin
    .from("assistants")
    .select("id, teacher_id, name, role, user_id")
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .abortSignal(AbortSignal.timeout(5000)).maybeSingle();

  if (assistantById) {
    const access = await getTeacherAccess(admin, assistantById.teacher_id);
    if (!access.blocked) {
      return {
        userId: user.id,
        email: user.email ?? null,
        name: assistantById.name,
        role: assistantById.role,
        teacherId: assistantById.teacher_id,
        trialEnded: access.trialEnded,
        readOnly: access.readOnly,
      };
    }
  }

  // ربط المساعد بالإيميل مشروط ببريد مؤكد: الشرط اللي فوق
  // (!user.email_confirmed_at) هو الحارس، وكلمة السر لوحدها ما بتأكدش
  // بريد مساعد (auth-login-recovery). ما تشيلش أي شرط من الاتنين.
  if (user.email && user.email_confirmed_at) {
    const { data: assistantByEmail } = await admin
      .from("assistants")
      .select("id, teacher_id, name, role, user_id")
      .eq("email", user.email)
      .abortSignal(AbortSignal.timeout(5000)).maybeSingle();

    // مساعد مربوط بحساب تاني صراحة ما يتلقطش بالإيميل من حساب غيره.
    if (
      assistantByEmail &&
      (!assistantByEmail.user_id || assistantByEmail.user_id === user.id)
    ) {
      const access = await getTeacherAccess(admin, assistantByEmail.teacher_id);
      if (!access.blocked) {
        return {
          userId: user.id,
          email: user.email,
          name: assistantByEmail.name,
          role: assistantByEmail.role,
          teacherId: assistantByEmail.teacher_id,
          trialEnded: access.trialEnded,
          readOnly: access.readOnly,
        };
      }
    }
  }

  return null;
});

/**
 * هوية بوابة الإدارة: مالك أو طاقم إداري متدرج.
 *
 * - المالك: نفس الشروط الحالية حرفيًا — البريد المقيّد + عضوية
 *   platform_admins + جلسة بوابة صالحة. صلاحياته كاملة.
 * - الطاقم: عضوية platform_admins بدور معيّن من المالك وحالة مفعّلة
 *   + جلسة بوابة صالحة. الدور بيتقرأ من القاعدة في كل طلب، فإلغاؤه
 *   أو تعطيله بيشتغل فورًا حتى لو الجلسة لسه سارية.
 * - قبل تطبيق ترحيل الأدوار (أعمدة role/is_active مش موجودة) بيرجع
 *   السلوك الحالي بالضبط: المالك بس، ومفيش حد بياخد صلاحية جديدة.
 */
export const getPlatformAdmin = cache(
  async (): Promise<PlatformAdminContext | null> => {
    try {
      const supabase = await createClient();
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user?.email) return null;
      if (!user.email_confirmed_at) return null;

      const cookieStore = await cookies();
      const ownerToken = cookieStore.get(OWNER_SESSION_COOKIE)?.value;
      if (!await refreshOwnerSessionToken(ownerToken, user.id)) return null;

      // من سجّل عامل TOTP موثّقًا (اختياريًا من صفحة الأمان) لا يدخل
      // بوابة الإدارة بجلسة كلمة سر فقط (aal1): لازم الجلسة تكون aal2.
      // من لم يسجّل عاملًا لا يتأثر إطلاقًا — لا فرض مفاجئ على المالك.
      const { data: aal, error: aalError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      // فشل قراءة مستوى الضمان ما يفتحش البوابة: لو فيه عامل موثّق
      // والجلسة aal1، خطأ عابر كان بيعدّيها كأن مفيش عامل أصلًا.
      if (aalError || !aal) return null;
      if (aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        return null;
      }

      const admin = createAdminClient();
      const isOwnerEmail =
        user.email.trim().toLowerCase() === OWNER_EMAIL;

      // eslint-disable-next-line
      const { data, error } = await (admin.from("platform_admins") as any)
        .select("user_id, role, is_active")
        .eq("user_id", user.id)
        .abortSignal(AbortSignal.timeout(5000))
        .maybeSingle();

      if (error) {
        // أعمدة الأدوار لسه مش موجودة (الترحيل ما اتطبقش): عضوية
        // platform_admins + بريد المالك بس، زي قبل الأدوار بالضبط.
        const missingRoleColumns =
          error.code === "42703" ||
          error.code === "PGRST204" ||
          /role|is_active/i.test(error.message ?? "");
        if (!missingRoleColumns || !isOwnerEmail) return null;
        const { data: legacy, error: legacyError } = await admin
          .from("platform_admins")
          .select("user_id")
          .eq("user_id", user.id)
          .abortSignal(AbortSignal.timeout(5000))
          .maybeSingle();
        if (legacyError || !legacy) return null;
        return {
          userId: user.id,
          email: user.email,
          role: "owner",
          scopes: scopesForRole("owner"),
        };
      }

      if (!data) return null;

      if (isOwnerEmail) {
        // المالك ما بيتعطّلش ولا بيتنزّل دوره من جدول الأدوار:
        // هويته مربوطة بالبريد المقيّد + العضوية زي ما كانت.
        return {
          userId: user.id,
          email: user.email,
          role: "owner",
          scopes: scopesForRole("owner"),
        };
      }

      const role = (data as { role?: unknown }).role;
      const isActive = (data as { is_active?: unknown }).is_active === true;
      if (!isActive || !isAdminRole(role) || role === "owner") return null;

      return {
        userId: user.id,
        email: user.email,
        role,
        scopes: scopesForRole(role),
      };
    } catch {
      return null;
    }
  }
);

export function adminHasScope(
  admin: PlatformAdminContext,
  scope: AdminScope
): boolean {
  return roleHasScope(admin.role, scope);
}

/**
 * للصفحات الإدارية: جلسة إدارة صالحة + النطاق المطلوب.
 * اللي معندوش النطاق بيتحوّل لنظرة عامة يقدر يشوفها، أو لصفحة الدخول
 * لو مش إداري أصلًا. الفرض هنا على السيرفر قبل أي قراءة بيانات.
 */
export async function requireAdminScope(
  scope: AdminScope
): Promise<PlatformAdminContext> {
  const platformAdmin = await getPlatformAdmin();
  if (!platformAdmin) redirect("/owner/login");
  if (!adminHasScope(platformAdmin, scope)) {
    if (scope !== "dashboard.view" && adminHasScope(platformAdmin, "dashboard.view")) {
      redirect("/owner?denied=1");
    }
    redirect("/owner/login");
  }
  return platformAdmin;
}

/** للـ API الإدارية: نفس الفرض، بس بيرمي ApiAuthError بدل التحويل. */
export async function requireApiAdminScope(
  scope: AdminScope
): Promise<PlatformAdminContext> {
  const platformAdmin = await getPlatformAdmin();
  if (!platformAdmin) {
    throw new ApiAuthError(403, "غير مصرح بتنفيذ هذا الإجراء.");
  }
  if (!adminHasScope(platformAdmin, scope)) {
    throw new ApiAuthError(403, "دورك الإداري مش مسموح له بالإجراء ده.");
  }
  return platformAdmin;
}

/**
 * مالك المنصة بس (مش أي دور إداري): تعيين الأدوار وإعدادات المنصة.
 * باقي الصفحات بتستخدم requireAdminScope بنطاقها المحدد.
 */
export async function requireSuperAdmin(): Promise<PlatformAdminContext> {
  const platformAdmin = await getPlatformAdmin();
  if (!platformAdmin || platformAdmin.role !== "owner") redirect("/owner/login");
  return platformAdmin;
}

/**
 * API guard for work that creates something new: an ended trial or an expired
 * plan keeps the account readable, so writes are refused with a clear reason.
 */
export async function requireFullAccessApi(): Promise<AuthContext> {
  const context = await requireApiAuth("dashboard.view");
  if (context.readOnly) {
    throw new ApiAuthError(403, "التجربة خلصت أو الاشتراك انتهى. الحساب شغال للقراءة بس، وكلّمنا على واتساب للتجديد.");
  }
  return context;
}

/**
 * API guard للمالك بس. باقي مسارات الإدارة بتستخدم
 * requireApiAdminScope / guardOwnerApi بنطاق محدد لكل مسار.
 */
export async function requireApiSuperAdmin(): Promise<PlatformAdminContext> {
  const platformAdmin = await getPlatformAdmin();
  if (!platformAdmin || platformAdmin.role !== "owner") {
    throw new ApiAuthError(403, "غير مصرح بتنفيذ هذا الإجراء.");
  }
  return platformAdmin;
}

/**
 * للصفحات (Server Components): يحوّل إلى /login إذا لم يكن المستخدم مسجّلًا.
 */
/**
 * هل الحساب موقوف من الإدارة؟ بنستخدمها عشان نوديه لصفحة «موقوف»
 * بدل صفحة الدخول، فالسبب يبان له بدل ما يفتكر إن كلمة السر غلط.
 */
const getSuspendedState = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const admin = createAdminClient();
  const { data: teacher } = await admin
    .from("teachers")
    .select("is_suspended, subscription_status")
    .eq("id", user.id)
    .abortSignal(AbortSignal.timeout(5000)).maybeSingle<{ is_suspended: boolean | null; subscription_status: string | null }>();

  if (teacher?.is_suspended) return true;

  const { data: entitlement } = await admin
    .from("account_entitlements")
    .select("status")
    .eq("kind", "teacher")
    .eq("subject_id", user.id)
    .abortSignal(AbortSignal.timeout(5000)).maybeSingle<{ status: string }>();

  return entitlement?.status === "stopped";
});

/**
 * للصفحات اللي بتعمل شغل جديد (مولّدات، رفع، إنشاء): التجربة خلصت أو الاشتراك
 * انتهى يبقى الحساب مقروء، فنرجّعه للوحة مع بانر التجديد.
 */
export async function requireFullAccess(): Promise<AuthContext> {
  const context = await requireAuth();
  if (context.readOnly) redirect("/dashboard?locked=1");
  return context;
}

export async function requireAuth(): Promise<AuthContext> {
  const context = await getAuthContext();
  if (!context) {
    if (await getSuspendedState()) redirect("/suspended");
    redirect("/login");
  }
  if (context.trialEnded) {
    redirect("/trial-ended");
  }
  return context;
}

/**
 * للصفحات: يتطلب صلاحية محددة، وإلا يحوّل إلى لوحة التحكم.
 */
export async function requirePermission(
  permission: Permission
): Promise<AuthContext> {
  const context = await requireAuth();
  if (!hasPermission(context.role, permission)) {
    redirect("/dashboard");
  }
  return context;
}

export class ApiAuthError extends Error {
  status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = "ApiAuthError";
    this.status = status;
  }
}

/**
 * لمسارات الـ API: يرمي ApiAuthError بدل التحويل.
 * 401 = غير مسجّل، 403 = لا يملك الصلاحية.
 */
export async function requireApiAuth(
  permission?: Permission
): Promise<AuthContext> {
  const context = await getAuthContext();
  if (!context) {
    throw new ApiAuthError(401, "لازم تسجّل دخول الأول.");
  }
  if (context.trialEnded) {
    throw new ApiAuthError(403, "الحساب موقوف من الإدارة. كلّمنا على واتساب.");
  }
  if (permission && !hasPermission(context.role, permission)) {
    throw new ApiAuthError(403, "ليست لديك صلاحية تنفيذ هذا الإجراء.");
  }
  return context;
}

/**
 * يحوّل أي خطأ مصادقة إلى استجابة JSON مناسبة داخل مسارات الـ API.
 * يعيد null إذا لم يكن الخطأ من نوع ApiAuthError.
 */
export function authErrorResponse(error: unknown): Response | null {
  if (error instanceof ApiAuthError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return null;
      }
